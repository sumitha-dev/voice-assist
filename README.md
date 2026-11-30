# Voice Clinic Interpreter

Voice-first clinic interpreter that also coaches the patient on *how* to answer (never *what* to answer).
React (Vite, TypeScript) frontend + FastAPI backend. Nothing is stored server-side; the session lives in the browser tab.

## 1. Quick start (Docker)

Needs Docker with Compose v2.

```bash
cp backend/.env.example backend/.env     # first time only
docker compose up --build                # then open http://localhost:8080/?debug
```

With the default `.env` the backend runs on a **mock model**, so everything works except real free-form translation.
Table phrases and the ▶ sample work either way. To use a real model, see step 2.

- nginx serves the app on port 8080 and forwards `/api` to the backend container, so the browser talks to one address.
- Stop with `docker compose down`.
- After editing `backend/.env`, apply it with `docker compose up -d --force-recreate backend`.
- Use **desktop Chrome** (or Chrome on Android). `localhost` counts as a secure page, so the mic works without HTTPS.

## 2. Choose a model

Edit `backend/.env`. Pick one provider:

```bash
# Mock: canned output, no key needed (default)
LLM_PROVIDER=mock

# Gemini (Google AI Studio or Cloud key for the "Gemini API")
LLM_PROVIDER=gemini
GEMINI_API_KEY=your-key
LLM_MODEL=gemini-2.5-flash
LLM_THINKING_BUDGET=0            # 0 = no "thinking", much faster; leave empty for models that don't support it
LLM_TIMEOUT_SECONDS=8.0

# Sarvam AI (chat completions; endpoint, header and model id are unverified, all configurable)
LLM_PROVIDER=sarvam
SARVAM_API_KEY=your-key
LLM_MODEL=sarvam-105b            # or another current model id
LLM_TIMEOUT_SECONDS=30.0
SARVAM_BASE_URL=https://api.sarvam.ai
SARVAM_AUTH_HEADER=api-subscription-key
SARVAM_EXTRA_BODY='{"max_tokens":1500}'   # optional JSON merged into the request; keep the single quotes
```

Notes:
- Never commit `.env` (it is git-ignored) or paste keys into chat or code.
- Reasoning models can be slow (about 19 s for a turn with a large Sarvam model). The live loop targets under 3 s, so prefer a fast, non-reasoning model.
- Gemini's free tier may use your prompts to improve Google products: use demo phrases only, never real patient conversations.
- A running backend reads `.env` once at start. Restart it after any change.

Check that it works (a phrase that is not in the table, so it goes to the model):

```bash
curl -s -w "\n%{time_total}s\n" localhost:8080/api/turn -H 'Content-Type: application/json' \
  -d '{"transcript":"உங்களுக்கு நெஞ்சு வலி இருக்கா?","speaker":"staff","source_lang":"ta","target_lang":"hi"}'
```

Good: real Hindi in `translation` and `"source":"llm"`. If you see `"source":"fallback"`, read the backend log
(`docker compose logs backend`) for a line starting `model call failed:` and see Troubleshooting.

## 3. Try it in the UI

Open `http://localhost:8080/?debug` in Chrome and allow the microphone.

1. **▶ (header) plays the scripted sample**: a Tamil-staff fever visit with a Hindi patient. It needs no mic and no model.
2. **Mic, table phrase**: press the big mic, then say in Tamil "எத்தனை நாளா காய்ச்சல் இருக்கு". Instant Hindi meaning, coaching line and next-question nudge.
3. **Mic, model phrase**: say a Tamil question that is not in the table. Expect a few seconds of "translating".
4. **Patient reply and read-back**: answer in Hindi, e.g. "तीन दिन से बुखार है". For numbers, allergies, doses and similar, the app reads it back ("सही है?") and only continues on a clear "हाँ".
5. **Recap**: say "खत्म" or press **Done** for a spoken recap and a replay card.

Controls (bottom dock): **Slow** speech, big **mic**, big **Repeat** (replays the last line, even mid-conversation), **Done**.
The header has the sample button and the language pickers; the swap icon switches staff and patient languages.
The `?debug` line shows which voices exist (`hi-IN`, `ta-IN`, `te-IN`) and what the browser last heard.

## 4. Test on a phone

The mic needs a secure page, and `http://192.168.x.x` is not one. Easiest fix is USB debugging:

1. Phone: Settings, About phone, tap Build number 7 times, then Developer options, enable **USB debugging**. Plug in the cable and accept the prompt.
2. Laptop, either `adb reverse tcp:8080 tcp:8080`, or in desktop Chrome open `chrome://inspect/#devices`, tick **Discover USB devices**, **Port forwarding...**, add `8080` -> `localhost:8080`, tick **Enable port forwarding**.
3. In Chrome on the phone open `http://localhost:8080/?debug` and allow the mic.
4. Check the voice line. You want `yes` for `hi-IN`, `ta-IN` and `te-IN`. If Tamil or Telugu show `NO`, install or update **Speech Services by Google** and enable those voices in Settings, Text-to-speech.

(Alternatives: same Wi-Fi plus `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, or an HTTPS tunnel.)

## 5. Run without Docker (development)

```bash
# backend (terminal 1)
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env
set -a; . ./.env; set +a      # the shell strips double quotes; keep JSON values single-quoted in .env
.venv/bin/uvicorn app.main:app --reload --port 8000
.venv/bin/python -m pytest -q

# frontend (terminal 2)
cd frontend && npm install && npm run dev      # http://localhost:5173, /api proxied to :8000
```

For a phone use port `5173` in the port-forwarding step.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Turn falls back, UI says to ask for an interpreter | Model call failed | Read the `model call failed:` log line (below) |
| Log: `ReadTimeout` | Model slower than `LLM_TIMEOUT_SECONDS` | Raise it, or use a faster model |
| Log: `ConnectTimeout` | Provider unreachable from the backend | Check network, IPv6, VPN or proxy |
| Log: `HTTP 4xx: ...` | Bad key, model id, header or API not enabled | The message after the code says which |
| Log: `empty model reply (finish_reason='length')` | `max_tokens` too small for a reasoning model | Raise `max_tokens` or remove the cap |
| Log: `SARVAM_EXTRA_BODY is not valid JSON` | Double quotes stripped from `.env` | Wrap the value in single quotes |
| "Too noisy, please repeat" on clear speech | Chrome reports confidence 0 | Already handled; hard-reload the page |
| Tamil/Telugu voice silent or wrong | No such TTS voice on this device | Test on Android with Google speech services |
| `curl` returns in about 2 ms with `fallback` | Provider config broke before any request | Check `LLM_PROVIDER` and `.env` values |

## Layout

- `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf` - one-command setup
- `backend/app/main.py` - `/api/turn` (phrase table, then model, then safety filter, plus next-question nudge), `/api/recap`, `/api/phrases`, `/api/health`
- `backend/app/llm.py` - model providers (mock, Gemini, Sarvam), chosen by env
- `backend/app/phrases.py` - about 33 clinic phrases, every direction between Tamil, Hindi and Telugu (draft translations)
- `backend/app/nextq.py` - visit checklist that picks the next-question nudge
- `backend/app/safety.py` - suggestions never contain numbers; critical fields force confirmation
- `frontend/src/App.tsx` - the single screen and turn loop; `speech.ts` wraps the Web Speech API; `sample.ts` is the scripted demo

## What works

- Languages: staff Tamil, Telugu or Hindi; patient Hindi, Telugu or Tamil (never the same on both sides).
- Live loop: staff speaks, patient hears the meaning, how to answer and a next-question nudge, then replies.
- Safety: read-back gate on critical fields, 6 s silence prompt, noise retries, human-interpreter handoff, offline phrase-table fallback.
- Spoken recap built only from what staff said, with a replay card.
- ▶ sample: scripted Tamil-staff fever visit (Hindi full, Telugu short). Needs no mic or API key.

## Caveats

- All Hindi, Telugu and Tamil text in the phrase table and sample are drafts: have native speakers verify before real use.
- Needs Chrome (Web Speech API). Speech recognition may send audio to the browser vendor's cloud.
- Free-form translation needs a real model; with the mock, only table phrases and the sample are meaningful.
- Not a medical device. Never rely on it without a human interpreter for decisions about dosage, allergies or pregnancy.
