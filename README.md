# Voice Clinic Interpreter

Voice-first clinic interpreter that also coaches the patient on how to answer.
React (Vite, TypeScript) frontend + FastAPI backend. Nothing is stored server-side.

## Run

```bash
# backend (terminal 1)
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env        # LLM_PROVIDER=mock works with no key; set gemini + GEMINI_API_KEY for real turns
set -a; . ./.env; set +a
.venv/bin/uvicorn app.main:app --reload --port 8000
.venv/bin/python -m pytest

# frontend (terminal 2)
cd frontend && npm install && npm run dev   # http://localhost:5173, /api proxied to :8000
```

Use Chrome on Android (or desktop Chrome) for the Web Speech API.

## Layout

- `backend/app/main.py` - `/api/turn` (phrase table, then model, then safety filter, plus next-question nudge), `/api/recap`, `/api/phrases`
- `backend/app/nextq.py` - visit checklist that picks the next-question nudge
- `backend/app/llm.py` - model provider (mock / Gemini), chosen by env
- `backend/app/safety.py` - suggestions never contain numbers; critical fields force confirmation
- `frontend/src/App.tsx` - single screen and turn loop; `speech.ts` wraps Web Speech

## What works

- Languages: staff Tamil or Telugu, patient Hindi, Telugu or Tamil (never the same on both sides).
- Live loop: staff speaks, patient hears meaning + how to answer + a next-question nudge, patient replies.
- Safety: read-back gate on critical fields, 6 s silence prompt, noise retries, human-interpreter handoff.
- Say "khatam" (or tap Done) for a spoken recap built only from what staff said, with a replay card.
- Repeat button replays the last line, even mid-conversation.
- Play sample: scripted Tamil-staff fever visit (Hindi full, Telugu short). Works without a mic or API key.

## Caveats

- All Hindi/Telugu/Tamil translations in the phrase table and sample are drafts: have native speakers verify.
- Needs Chrome (Web Speech API); the phone needs HTTPS for the mic. `?debug` shows which voices exist.
- Without `LLM_PROVIDER=gemini` + a key, live turns use the mock model.
