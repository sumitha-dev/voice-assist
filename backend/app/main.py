import logging
import os

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import nextq, phrases, safety
from .llm import Provider, get_provider
from .schemas import RecapRequest, RecapResponse, TurnRequest, TurnResponse

log = logging.getLogger("uvicorn.error")


def _why(exc: Exception) -> str:
    """Safe failure reason for logs: error type, HTTP status and Google's message. Never the transcript or key."""
    if isinstance(exc, httpx.HTTPStatusError):
        try:
            msg = exc.response.json().get("error", {}).get("message", "")
        except ValueError:
            msg = ""
        return f"HTTP {exc.response.status_code}: {msg[:300]}"
    if isinstance(exc, ValueError):
        return f"{type(exc).__name__}: {str(exc)[:300]}"
    return type(exc).__name__


app = FastAPI(title="Voice Clinic Interpreter")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(","),
    allow_methods=["POST", "GET"],
    allow_headers=["*"],
)

_provider: Provider | None = None


def provider() -> Provider:
    global _provider
    if _provider is None:
        _provider = get_provider()
    return _provider


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/phrases")
def phrase_table() -> list[dict]:
    return phrases.export()


@app.post("/api/recap", response_model=RecapResponse)
async def recap(req: RecapRequest) -> RecapResponse:
    """Spoken recap built only from what staff said. Stateless; nothing is stored."""
    try:
        text = await provider().recap(req)
        return RecapResponse(recap=text, source="llm")
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as exc:
        log.warning("recap call failed: %s", _why(exc))
        # Model unavailable: fall back to the last staff lines verbatim, never anything new.
        return RecapResponse(recap=" ".join(req.lines[-2:]), source="fallback")


@app.post("/api/turn", response_model=TurnResponse)
async def turn(req: TurnRequest) -> TurnResponse:
    """One conversation turn. Stateless: nothing is stored or logged."""
    hit = phrases.lookup(req.source_lang, req.target_lang, req.transcript)
    if hit:
        resp = TurnResponse(
            heard=req.transcript,
            normalized=req.transcript,
            translation=hit,
            suggested_reply="",
            confidence=1.0,
            needs_confirmation=False,
            source="table",
        )
    else:
        try:
            resp = await provider().translate(req)
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as exc:
            log.warning("model call failed: %s", _why(exc))
            # Model down, slow or malformed: tell the client to fall back / hand off.
            resp = TurnResponse(
                heard=req.transcript,
                normalized=req.transcript,
                translation="",
                suggested_reply="",
                confidence=0.0,
                needs_confirmation=True,
                source="fallback",
            )
    patient_lang = req.target_lang if req.speaker == "staff" else req.source_lang
    resp = safety.enforce(resp, patient_lang)
    if req.speaker == "staff" and resp.source != "fallback":
        resp = resp.model_copy(update={
            "nudge": nextq.next_nudge([*req.history, req.transcript, resp.normalized], patient_lang)
        })
    return resp
