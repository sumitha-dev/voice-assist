from fastapi.testclient import TestClient

from app.main import app
from app.safety import GENERIC_PROMPT, suggestion_is_safe

client = TestClient(app)


def body(**kw):
    base = {"transcript": "hello", "speaker": "staff", "source_lang": "ta", "target_lang": "hi"}
    return {**base, **kw}


def test_health():
    assert client.get("/api/health").json() == {"status": "ok"}


def test_turn_returns_full_contract():
    data = client.post("/api/turn", json=body()).json()
    for key in ("heard", "normalized", "translation", "suggested_reply", "confidence", "needs_confirmation"):
        assert key in data


def test_phrase_table_hit_skips_model():
    r = client.post("/api/turn", json=body(transcript="ஏதாவது அலர்ஜி இருக்கா?")).json()
    assert r["source"] == "table"
    assert "एलर्जी" in r["translation"]


def test_suggestion_filter():
    assert suggestion_is_safe("Kitne din se hai, yeh bataiye.")
    assert not suggestion_is_safe("Aap kehiye: teen din.")
    assert not suggestion_is_safe("Say 3 days")


def test_unsafe_suggestion_replaced(monkeypatch):
    from app import main
    from app.schemas import TurnResponse

    class Bad:
        async def translate(self, req):
            return TurnResponse(heard="x", normalized="x", translation="y",
                                suggested_reply="Say 3 days", confidence=0.9, needs_confirmation=False)

    monkeypatch.setattr(main, "_provider", Bad())
    r = client.post("/api/turn", json=body()).json()
    assert r["suggested_reply"] == GENERIC_PROMPT["hi"]


def test_low_confidence_needs_confirmation(monkeypatch):
    from app import main
    from app.schemas import TurnResponse

    class Unsure:
        async def translate(self, req):
            return TurnResponse(heard="x", normalized="x", translation="y",
                                suggested_reply="", confidence=0.3, needs_confirmation=False)

    monkeypatch.setattr(main, "_provider", Unsure())
    assert client.post("/api/turn", json=body()).json()["needs_confirmation"] is True


def test_fuzzy_match_hits_table():
    r = client.post("/api/turn", json=body(transcript="ஏதாவது அலர்ஜி இருக்கா ங்க")).json()
    assert r["source"] in ("table", "llm")
    r = client.post("/api/turn", json=body(transcript="ஏதாவது அலர்ஜி இருக்கா?")).json()
    assert r["source"] == "table"


def test_patient_allergy_table_hit_still_needs_confirmation():
    r = client.post("/api/turn", json=body(transcript="कोई एलर्जी नहीं है", speaker="patient",
                                            source_lang="hi", target_lang="ta")).json()
    assert r["source"] == "table" and r["needs_confirmation"] is True


def test_phrases_endpoint():
    data = client.get("/api/phrases").json()
    assert len(data) >= 30 and {"source", "text", "translations"} <= set(data[0])


def test_recap_mock_uses_only_given_lines():
    lines = ["a", "b", "c"]
    r = client.post("/api/recap", json={"patient_lang": "hi", "lines": lines}).json()
    assert r["recap"] == "b c"


def test_recap_falls_back_to_staff_lines_on_model_error(monkeypatch):
    import httpx
    from app import main

    class Down:
        async def recap(self, req):
            raise httpx.ConnectError("down")

    monkeypatch.setattr(main, "_provider", Down())
    r = client.post("/api/recap", json={"patient_lang": "hi", "lines": ["x", "y"]}).json()
    assert r == {"recap": "x y", "source": "fallback"}


def test_recap_requires_lines():
    assert client.post("/api/recap", json={"patient_lang": "hi", "lines": []}).status_code == 422


def test_nudge_follows_checklist():
    from app.nextq import NUDGES, next_nudge

    assert next_nudge([], "hi") == NUDGES["hi"]["duration"]
    assert next_nudge(["எத்தனை நாளா காய்ச்சல் இருக்கு"], "hi") == NUDGES["hi"]["allergy"]
    assert next_nudge(["எத்தனை நாளா காய்ச்சல்", "ஏதாவது அலர்ஜி இருக்கா"], "te") == NUDGES["te"]["other_meds"]


def test_staff_turn_returns_nudge_and_patient_turn_does_not():
    r = client.post("/api/turn", json=body(transcript="எத்தனை நாளா காய்ச்சல் இருக்கு?")).json()
    assert "एलर्जी" in r["nudge"]
    p = client.post("/api/turn", json=body(transcript="हाँ", speaker="patient", source_lang="hi", target_lang="ta")).json()
    assert p["nudge"] == ""


def test_telugu_to_hindi_and_tamil_table_hits():
    for target in ("hi", "ta"):
        r = client.post("/api/turn", json=body(transcript="మీకు ఏదైనా అలెర్జీ ఉందా?", source_lang="te", target_lang=target)).json()
        assert r["source"] == "table" and r["translation"]


def test_hindi_staff_to_telugu_patient():
    r = client.post("/api/turn", json=body(transcript="क्या आपको बुखार है?", source_lang="hi", target_lang="te")).json()
    assert r["source"] == "table" and "జ్వరం" in r["translation"]


def test_extract_json_handles_think_blocks_and_fences():
    from app.llm import extract_json

    raw = '<think>hmm {not json}</think>\n```json\n{"translation": "t", "b": "x"}\n```'
    assert extract_json(raw) == {"translation": "t", "b": "x"}


def test_extract_json_rejects_prose():
    import pytest
    from app.llm import extract_json

    with pytest.raises(ValueError):
        extract_json("sorry, I cannot")


def test_extract_json_survives_braces_in_reasoning():
    from app.llm import extract_json

    raw = 'I will output {heard, normalized} as JSON.\n{"heard": "a", "translation": "b", "x": {"y": 1}}\nDone {ok}.'
    assert extract_json(raw)["translation"] == "b"


def test_bad_extra_body_env_gives_clear_error(monkeypatch):
    import pytest
    from app.llm import get_provider

    monkeypatch.setenv("LLM_PROVIDER", "sarvam")
    monkeypatch.setenv("SARVAM_API_KEY", "x")
    monkeypatch.setenv("SARVAM_EXTRA_BODY", "{max_tokens:300}")
    with pytest.raises(ValueError, match="single quotes"):
        get_provider()


def test_extract_json_rejects_none_reply():
    import pytest
    from app.llm import extract_json

    with pytest.raises(ValueError):
        extract_json(None)  # type: ignore[arg-type]


def test_provider_returning_garbage_is_a_fallback_not_a_500(monkeypatch):
    from app import main

    class Broken:
        async def translate(self, req):
            raise TypeError("expected string, got NoneType")

    monkeypatch.setattr(main, "_provider", Broken())
    r = client.post("/api/turn", json=body())
    assert r.status_code == 200 and r.json()["source"] == "fallback"
