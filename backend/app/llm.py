"""Model provider abstraction. The model is config, not code: swap via LLM_PROVIDER / LLM_MODEL."""

import json
import os
import re
from typing import Protocol

import httpx

from .schemas import Lang, RecapRequest, TurnRequest, TurnResponse

LANG_NAMES = {"hi": "Hindi", "ta": "Tamil", "te": "Telugu"}

SYSTEM_PROMPT = """You interpret a clinic counter conversation between {src} and {dst}.
Steps: (1) normalize the transcript into standard {src}, resolving dialect and accent
(Kongu Tamil, Bhojpuri-influenced Hindi, Telugu dialects); (2) translate into {dst};
(3) pass English medical words (BP, sugar, fever, tablet) through unchanged.
Return ONLY JSON with keys: heard, normalized, translation, suggested_reply, confidence, needs_confirmation.
suggested_reply (only when speaker is staff): a short {dst} prompt telling the patient HOW to answer
(e.g. "say how many days"). It must NEVER contain a number, drug name, allergy, or yes/no value.
For speaker=patient, suggested_reply is "". confidence is 0..1. needs_confirmation is true for any
dosage, allergy, pregnancy, age, duration or number."""


RECAP_PROMPT = """You are given what a clinic staff member said to a patient, already in {lang}.
Write a short spoken recap in simple {lang} (at most 3 sentences) of ONLY the medicine
instructions, tests and follow-up that appear in those lines. Add nothing that is not there:
no new doses, drugs, advice or numbers. If there are no such instructions, return an empty string.
Return plain text only."""


class Provider(Protocol):
    async def translate(self, req: TurnRequest) -> TurnResponse: ...
    async def recap(self, req: RecapRequest) -> str: ...


class MockProvider:
    """Canned output so the whole stack runs with no API key."""

    async def recap(self, req: RecapRequest) -> str:
        return " ".join(req.lines[-2:])

    async def translate(self, req: TurnRequest) -> TurnResponse:
        staff = req.speaker == "staff"
        return TurnResponse(
            heard=req.transcript,
            normalized=req.transcript,
            translation=f"[{req.target_lang}] {req.transcript}",
            suggested_reply="Kitne din se hai, yeh bataiye." if staff else "",
            confidence=0.9,
            needs_confirmation=False,
            source="llm",
        )


class GeminiProvider:
    def __init__(self, api_key: str, model: str, timeout: float, thinking_budget: int | None = None) -> None:
        self.api_key, self.model, self.timeout = api_key, model, timeout
        self.thinking_budget = thinking_budget

    def _gen_config(self, **extra) -> dict:
        cfg = {"temperature": 0.1, **extra}
        if self.thinking_budget is not None:  # 0 = no thinking: much faster on 2.5 Flash
            cfg["thinkingConfig"] = {"thinkingBudget": self.thinking_budget}
        return cfg

    def _timeout(self, factor: float = 1.0) -> httpx.Timeout:
        # Generous connect time (first TLS handshake can be slow); the read limit is the real latency budget.
        return httpx.Timeout(self.timeout * factor, connect=max(5.0, self.timeout))

    async def translate(self, req: TurnRequest) -> TurnResponse:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
        system = SYSTEM_PROMPT.format(src=LANG_NAMES[req.source_lang], dst=LANG_NAMES[req.target_lang])
        user = json.dumps(
            {"speaker": req.speaker, "transcript": req.transcript, "recent": req.history},
            ensure_ascii=False,
        )
        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": user}]}],
            "generationConfig": self._gen_config(responseMimeType="application/json"),
        }
        async with httpx.AsyncClient(timeout=self._timeout()) as client:
            r = await client.post(url, params={"key": self.api_key}, json=body)
            r.raise_for_status()
        text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
        return TurnResponse(**json.loads(text), source="llm")

    async def recap(self, req: RecapRequest) -> str:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
        async with httpx.AsyncClient(timeout=self._timeout(2)) as client:
            r = await client.post(url, params={"key": self.api_key}, json=_gemini_recap_body(req, self._gen_config()))
            r.raise_for_status()
        return r.json()["candidates"][0]["content"]["parts"][0]["text"].strip()


def _gemini_recap_body(req: RecapRequest, gen_config: dict) -> dict:
    return {
        "systemInstruction": {"parts": [{"text": RECAP_PROMPT.format(lang=LANG_NAMES[req.patient_lang])}]},
        "contents": [{"role": "user", "parts": [{"text": "\n".join(req.lines)}]}],
        "generationConfig": gen_config,
    }


def extract_json(text: str, must_have: str = "translation") -> dict:
    """Find the model's JSON answer inside a chat reply that may include reasoning, notes or fences.

    Tries every '{' as a start and keeps the last complete object containing `must_have`.
    """
    if not isinstance(text, str):
        raise ValueError("model reply was not text")
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.S)
    decoder = json.JSONDecoder()
    found: dict | None = None
    for m in re.finditer(r"\{", text):
        try:
            obj, _ = decoder.raw_decode(text[m.start():])
        except ValueError:
            continue
        if isinstance(obj, dict) and must_have in obj:
            found = obj
    if found is None:
        raise ValueError("no JSON answer in model reply")
    return found


def strip_think(text: str) -> str:
    return re.sub(r"<think>.*?</think>", "", text, flags=re.S).strip()


class SarvamProvider:
    """Sarvam AI chat completions. UNVERIFIED against current docs: base URL, auth header and
    model id are all env-configurable (SARVAM_BASE_URL, SARVAM_AUTH_HEADER, LLM_MODEL)."""

    def __init__(self, api_key: str, model: str, timeout: float, base_url: str, auth_header: str, extra_body: dict | None = None) -> None:
        self.model, self.timeout = model, timeout
        self.extra_body = extra_body or {}
        self.url = f"{base_url.rstrip('/')}/v1/chat/completions"
        self.headers = {auth_header: api_key, "Content-Type": "application/json"}

    async def _chat(self, system: str, user: str, factor: float = 1.0) -> str:
        body = {
            "model": self.model,
            "temperature": 0.1,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            **self.extra_body,  # e.g. {"max_tokens": 300} or a reasoning-effort field, from SARVAM_EXTRA_BODY
        }
        timeout = httpx.Timeout(self.timeout * factor, connect=max(5.0, self.timeout))
        async with httpx.AsyncClient(timeout=timeout) as client:
            r = await client.post(self.url, headers=self.headers, json=body)
            r.raise_for_status()
        choice = r.json()["choices"][0]
        content = choice.get("message", {}).get("content")
        if not content:
            # Reasoning models can spend the whole output budget thinking and return nothing.
            raise ValueError(
                f"empty model reply (finish_reason={choice.get('finish_reason')!r}); "
                "raise max_tokens in SARVAM_EXTRA_BODY or use a faster model"
            )
        if os.getenv("LLM_DEBUG") == "1":  # dev only: this logs patient text
            print("RAW MODEL REPLY:", repr(content[:1500]), flush=True)
        return content

    async def translate(self, req: TurnRequest) -> TurnResponse:
        system = SYSTEM_PROMPT.format(src=LANG_NAMES[req.source_lang], dst=LANG_NAMES[req.target_lang])
        user = json.dumps(
            {"speaker": req.speaker, "transcript": req.transcript, "recent": req.history}, ensure_ascii=False
        )
        return TurnResponse(**extract_json(await self._chat(system, user)), source="llm")

    async def recap(self, req: RecapRequest) -> str:
        system = RECAP_PROMPT.format(lang=LANG_NAMES[req.patient_lang])
        return strip_think(await self._chat(system, "\n".join(req.lines), factor=2))


def _env_json(name: str) -> dict:
    raw = os.getenv(name) or "{}"
    try:
        value = json.loads(raw)
    except ValueError as exc:
        raise ValueError(
            f"{name} is not valid JSON (got {raw!r}). In .env wrap it in single quotes: {name}='{{\"max_tokens\":300}}'"
        ) from exc
    if not isinstance(value, dict):
        raise ValueError(f"{name} must be a JSON object")
    return value


def get_provider() -> Provider:
    kind = os.getenv("LLM_PROVIDER", "mock")
    if kind == "gemini":
        return GeminiProvider(
            api_key=os.environ["GEMINI_API_KEY"],
            model=os.getenv("LLM_MODEL", "gemini-2.0-flash"),
            timeout=float(os.getenv("LLM_TIMEOUT_SECONDS", "2.0")),
            thinking_budget=int(os.environ["LLM_THINKING_BUDGET"]) if os.getenv("LLM_THINKING_BUDGET") else None,
        )
    if kind == "sarvam":
        return SarvamProvider(
            api_key=os.environ["SARVAM_API_KEY"],
            model=os.getenv("LLM_MODEL", "sarvam-m"),
            timeout=float(os.getenv("LLM_TIMEOUT_SECONDS", "2.0")),
            base_url=os.getenv("SARVAM_BASE_URL", "https://api.sarvam.ai"),
            auth_header=os.getenv("SARVAM_AUTH_HEADER", "api-subscription-key"),
            extra_body=_env_json("SARVAM_EXTRA_BODY"),
        )
    return MockProvider()
