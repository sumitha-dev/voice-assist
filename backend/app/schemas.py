from typing import Literal

from pydantic import BaseModel, Field

Lang = Literal["hi", "ta", "te"]
Role = Literal["staff", "patient"]


class TurnRequest(BaseModel):
    transcript: str = Field(min_length=1, max_length=1000)
    speaker: Role
    source_lang: Lang
    target_lang: Lang
    recognition_confidence: float = Field(default=1.0, ge=0.0, le=1.0)
    # Last few normalized lines, oldest first, so next-question prediction has context.
    history: list[str] = Field(default_factory=list, max_length=10)


class TurnResponse(BaseModel):
    """Strict contract from the plan: every field always present."""

    heard: str
    normalized: str
    translation: str
    suggested_reply: str
    confidence: float = Field(ge=0.0, le=1.0)
    needs_confirmation: bool
    source: Literal["table", "llm", "fallback"] = "llm"
    nudge: str = ""  # staff turns only: what the doctor will likely ask next


class RecapRequest(BaseModel):
    patient_lang: Lang
    # What staff said, already translated into the patient's language, oldest first.
    lines: list[str] = Field(min_length=1, max_length=30)


class RecapResponse(BaseModel):
    recap: str
    source: Literal["llm", "fallback"] = "llm"
