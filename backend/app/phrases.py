"""Phrase table: checked before the model, and the offline fallback.

Keyed by (source_lang, normalized phrase) -> {target_lang: translation}.
Starts with a few seed entries; grow to ~50 for Hindi/Tamil and ~15 for Telugu.
"""

from .schemas import Lang

PHRASES: dict[tuple[Lang, str], dict[Lang, str]] = {
    ("ta", "எத்தனை நாளா காய்ச்சல் இருக்கு"): {
        "hi": "आपको बुखार कितने दिन से है?",
        "te": "మీకు జ్వరం ఎన్ని రోజులుగా ఉంది?",
    },
    ("ta", "ஏதாவது அலர்ஜி இருக்கா"): {
        "hi": "क्या आपको किसी चीज़ से एलर्जी है?",
        "te": "మీకు ఏదైనా అలెర్జీ ఉందా?",
    },
}


def _norm(text: str) -> str:
    return " ".join(text.strip().lower().replace("?", "").replace("।", "").split())


def lookup(source: Lang, target: Lang, text: str) -> str | None:
    return PHRASES.get((source, _norm(text)), {}).get(target)
