"""Next-question prediction: a fixed visit checklist, not a model guess.

We look at what staff have already asked and nudge the patient about the next unasked
topic, in the patient's language. The nudge only names the *topic*, never an answer.
"""

from .schemas import Lang

ORDER = ["duration", "allergy", "other_meds", "pregnancy"]

KEYWORDS: dict[str, tuple[str, ...]] = {
    "duration": ("நாளா", "நாள்", "days", "how long", "कितने दिन", "ఎన్ని రోజులు"),
    "allergy": ("அலர்ஜி", "ஒவ்வாமை", "allergy", "allergic", "एलर्जी", "అలెర్జీ"),
    "other_meds": ("வேற மாத்திரை", "வேற ஏதாவது மாத்திரை", "other medicine", "other tablet", "कोई और दवा", "ఇంకా ఏదైనా మందులు"),
    "pregnancy": ("கர்ப்ப", "pregnan", "गर्भ", "గర్భ"),
}

NUDGES: dict[Lang, dict[str, str]] = {
    "hi": {
        "duration": "डॉक्टर शायद पूछेंगे कि कितने दिन से है।",
        "allergy": "डॉक्टर शायद एलर्जी के बारे में पूछेंगे।",
        "other_meds": "डॉक्टर शायद पूछेंगे कि आप कोई और दवा ले रहे हैं या नहीं।",
        "pregnancy": "डॉक्टर शायद गर्भावस्था के बारे में पूछेंगे, अगर यह आप पर लागू हो।",
    },
    "te": {
        "duration": "డాక్టర్ గారు బహుశా ఎన్ని రోజులుగా ఉందో అడుగుతారు.",
        "allergy": "డాక్టర్ గారు బహుశా అలెర్జీ గురించి అడుగుతారు.",
        "other_meds": "డాక్టర్ గారు బహుశా మీరు వేరే మందులు వాడుతున్నారా అని అడుగుతారు.",
        "pregnancy": "మీకు వర్తిస్తే, డాక్టర్ గారు గర్భం గురించి అడగవచ్చు.",
    },
    "ta": {
        "duration": "எத்தனை நாளாக இருக்கிறது என்று மருத்துவர் கேட்கலாம்.",
        "allergy": "மருத்துவர் ஒவ்வாமை பற்றி கேட்கலாம்.",
        "other_meds": "வேறு மருந்துகள் சாப்பிடுகிறீர்களா என்று மருத்துவர் கேட்கலாம்.",
        "pregnancy": "பொருந்தினால், கர்ப்பம் பற்றி மருத்துவர் கேட்கலாம்.",
    },
}


def topics_asked(lines: list[str]) -> set[str]:
    blob = " ".join(lines).lower()
    return {t for t, words in KEYWORDS.items() if any(w.lower() in blob for w in words)}


def next_nudge(asked_lines: list[str], patient_lang: Lang) -> str:
    asked = topics_asked(asked_lines)
    for topic in ORDER:
        if topic not in asked:
            return NUDGES[patient_lang][topic]
    return ""
