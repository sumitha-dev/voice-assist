"""Model provider abstraction. The model is config, not code: swap via LLM_PROVIDER / LLM_MODEL."""

import json
import os
from typing import Protocol

import httpx

from .schemas import TurnRequest, TurnResponse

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


class Provider(Protocol):
    async def translate(self, req: TurnRequest) -> TurnResponse: ...


class MockProvider:
    """Canned output so the whole stack runs with no API key."""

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
    def __init__(self, api_key: str, model: str, timeout: float) -> None:
        self.api_key, self.model, self.timeout = api_key, model, timeout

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
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
        }
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            r = await client.post(url, params={"key": self.api_key}, json=body)
            r.raise_for_status()
        text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
        return TurnResponse(**json.loads(text), source="llm")


def get_provider() -> Provider:
    kind = os.getenv("LLM_PROVIDER", "mock")
    if kind == "gemini":
        return GeminiProvider(
            api_key=os.environ["GEMINI_API_KEY"],
            model=os.getenv("LLM_MODEL", "gemini-2.0-flash"),
            timeout=float(os.getenv("LLM_TIMEOUT_SECONDS", "2.0")),
        )
    return MockProvider()
