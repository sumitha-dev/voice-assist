"""Server-side safety rules. The prompt asks the model to behave; this code enforces it.

Rule: suggestions coach the *form* of an answer ("say how many days"), never the
*fact* (numbers, drugs, yes/no). Critical fields always need read-back confirmation.
"""

import re

from .schemas import Lang, TurnResponse

_DIGITS = re.compile(r"[0-9०-९௦-௯౦-౯]")  # latin, devanagari, tamil, telugu

# Romanised and native number words that must not appear in a suggestion.
_NUMBER_WORDS = {
    "one", "two", "three", "four", "five", "six", "seven", "ten",
    "ek", "do", "teen", "char", "paanch", "panch", "chhe", "saat", "das",
    "एक", "दो", "तीन", "चार", "पांच", "पाँच", "छह", "सात", "दस",
    "ஒன்று", "இரண்டு", "மூன்று", "நான்கு", "ஐந்து", "ஆறு", "ஏழு", "பத்து",
    "ఒకటి", "రెండు", "మూడు", "నాలుగు", "ఐదు", "ఆరు", "ఏడు", "పది",
}

_CRITICAL_HINTS = {
    "allergy", "allergic", "dose", "dosage", "pregnant", "pregnancy", "age",
    "एलर्जी", "खुराक", "गर्भ", "उम्र", "उमर",
    "ஒவ்வாமை", "மாத்திரை", "கர்ப்ப", "வயது",
    "అలెర్జీ", "మోతాదు", "గర్భ", "వయస్సు",
}

GENERIC_PROMPT: dict[Lang, str] = {
    "hi": "Doctor ko apne shabdon mein bataiye.",
    "ta": "மருத்துவருக்கு உங்கள் வார்த்தைகளில் சொல்லுங்கள்.",
    "te": "డాక్టర్‌కు మీ మాటల్లో చెప్పండి.",
}


def suggestion_is_safe(text: str) -> bool:
    if _DIGITS.search(text):
        return False
    words = set(re.findall(r"\w+", text.lower()))
    return not (words & _NUMBER_WORDS)


def involves_critical_field(*texts: str) -> bool:
    blob = " ".join(texts).lower()
    return bool(_DIGITS.search(blob)) or any(h in blob for h in _CRITICAL_HINTS)


def enforce(resp: TurnResponse, patient_lang: Lang, min_confidence: float = 0.6) -> TurnResponse:
    data = resp.model_dump()
    if not suggestion_is_safe(resp.suggested_reply):
        data["suggested_reply"] = GENERIC_PROMPT[patient_lang]
    if involves_critical_field(resp.heard, resp.normalized, resp.translation):
        data["needs_confirmation"] = True
    if resp.confidence < min_confidence:
        data["needs_confirmation"] = True
    return TurnResponse(**data)
