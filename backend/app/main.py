import os

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import phrases, safety
from .llm import Provider, get_provider
from .schemas import TurnRequest, TurnResponse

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
        except (httpx.HTTPError, KeyError, ValueError):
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
    return safety.enforce(resp, patient_lang)
