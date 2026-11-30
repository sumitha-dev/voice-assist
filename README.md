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

- `backend/app/main.py` - `/api/turn`: phrase table first, then model, then safety filter
- `backend/app/llm.py` - model provider (mock / Gemini), chosen by env
- `backend/app/safety.py` - suggestions never contain numbers; critical fields force confirmation
- `frontend/src/App.tsx` - single screen and turn loop; `speech.ts` wraps Web Speech
