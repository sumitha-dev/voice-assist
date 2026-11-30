import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadPhrases, postTurnSafe } from "./api";
import { Check, Chat, Hourglass, Mic, Phone, Pill, Play, Repeat, Speaker, SpeakerOff, Stop, Swap, Warning } from "./Icons";
import { LANGS, type Lang } from "./languages";
import { SAMPLES, YES, noisyStaffLine } from "./sample";
import { availableVoices, listen, speak, speechSupported, stopSpeaking, type Listener } from "./speech";

type Phase = "idle" | "listening" | "translating" | "speaking";

interface Exchange {
  staffText: string;   // what staff said (staff language)
  patientMeaning: string; // meaning in patient language
  coaching: string;
  patientText: string; // what patient said (patient language)
  staffMeaning: string; // meaning in staff language
}

const EMPTY: Exchange = { staffText: "", patientMeaning: "", coaching: "", patientText: "", staffMeaning: "" };
const STAFF_LANG: Lang = "ta";

export default function App() {
  const [patientLang, setPatientLang] = useState<Lang>("hi");
  const [phase, setPhase] = useState<Phase>("idle");
  const [ex, setEx] = useState<Exchange>(EMPTY);
  const [slow, setSlow] = useState(false);
  const [note, setNote] = useState<ReactNode>(null);
  const run = useRef(0); // bumps on every start/stop so stale loops exit
  const listener = useRef<Listener | null>(null);
  const history = useRef<string[]>([]);
  const [recap, setRecap] = useState("");
  const [voices, setVoices] = useState<Record<string, boolean>>({});
  const debug = new URLSearchParams(location.search).has("debug");
  const patient = LANGS[patientLang];
  const staff = LANGS[STAFF_LANG];

  useEffect(() => { void loadPhrases(); }, []);

  useEffect(() => {
    const read = () => setVoices(availableVoices(["hi-IN", "ta-IN", "te-IN"]));
    read();
    speechSynthesis.addEventListener("voiceschanged", read);
    return () => speechSynthesis.removeEventListener("voiceschanged", read);
  }, []);

  const stop = useCallback(() => {
    run.current++;
    listener.current?.cancel();
    stopSpeaking();
    setPhase("idle");
  }, []);

  const isYes = (text: string, lang: Lang) => {
    const t = text.toLowerCase();
    const { yesWords, noWords } = LANGS[lang].strings;
    return yesWords.some((w) => t.includes(w)) && !noWords.some((w) => t.includes(w));
  };

  /**
   * Listen once per turn. Noise (heard but unclear): "please repeat", 2 retries, then null.
   * Silence: prompt once after 6 s, then keep waiting (up to 3 more windows), then null.
   */
  const hear = async (id: number, lang: Lang) => {
    const pack = LANGS[lang];
    let noisy = 0, silent = 0, prompted = false;
    while (id === run.current && noisy < 3 && silent < 4) {
      setPhase("listening");
      listener.current = listen(pack.locale);
      const heard = await listener.current.result;
      if (id !== run.current) return null;
      if (!heard) {
        silent++;
        if (!prompted) {
          prompted = true;
          setPhase("speaking");
          await speak(pack.strings.silence, pack.locale, slow);
        }
        continue;
      }
      if (heard.transcript.trim().length > 1 && heard.confidence >= 0.4) return heard;
      noisy++;
      setPhase("speaking");
      await speak(pack.strings.noisy, pack.locale, slow);
      if (noisy === 2) setNote(<><SpeakerOff size={28} /><Phone size={28} /></>);
    }
    return null;
  };

  /** Low confidence or failure: say so and send the patient to a human interpreter. Never guess. */
  const handoff = async (id: number) => {
    if (id !== run.current) return;
    setNote(<><Warning size={28} /><Phone size={28} /></>);
    setPhase("speaking");
    await speak(patient.strings.interpreter, patient.locale, slow);
  };

  /** Read back what we understood; only a clear yes lets it through. Two misses -> false. */
  const confirm = async (id: number, heardText: string) => {
    for (let tries = 0; tries < 2; tries++) {
      if (id !== run.current) return false;
      setPhase("speaking");
      await speak(patient.strings.readback(heardText), patient.locale, slow);
      const a = await hear(id, patientLang);
      if (!a) return false;
      if (isYes(a.transcript, patientLang)) return true;
    }
    return false;
  };

  const start = async () => {
    if (phase !== "idle") return stop(); // tap mic to interrupt
    const id = ++run.current;
    setNote(null);
    setEx(EMPTY);
    try {
      setPhase("speaking");
      await speak(patient.strings.welcome, patient.locale, slow);
      while (id === run.current) {
        // 1. staff speaks
        const s = await hear(id, STAFF_LANG);
        if (!s) break;
        setPhase("translating");
        const t = await postTurnSafe({
          transcript: s.transcript, speaker: "staff", source_lang: STAFF_LANG, target_lang: patientLang,
          recognition_confidence: s.confidence, history: history.current,
        });
        if (id !== run.current) break;
        if (t.source === "fallback" || t.confidence < 0.4 || !t.translation) { await handoff(id); break; }
        history.current.push(t.normalized);
        setEx((e) => ({ ...e, staffText: s.transcript, patientMeaning: t.translation, coaching: t.suggested_reply, patientText: "", staffMeaning: "" }));
        setPhase("speaking");
        await speak(t.translation, patient.locale, slow);
        if (t.suggested_reply) await speak(t.suggested_reply, patient.locale, slow);
        // 2. patient replies
        const p = await hear(id, patientLang);
        if (!p) break;
        setPhase("translating");
        const r = await postTurnSafe({
          transcript: p.transcript, speaker: "patient", source_lang: patientLang, target_lang: STAFF_LANG,
          recognition_confidence: p.confidence, history: history.current,
        });
        if (id !== run.current) break;
        if (r.source === "fallback" || !r.translation) { await handoff(id); break; }
        setEx((e) => ({ ...e, patientText: p.transcript }));
        if (r.needs_confirmation && !(await confirm(id, r.normalized))) {
          await handoff(id);
          break;
        }
        if (id !== run.current) break;
        setEx((e) => ({ ...e, staffMeaning: r.translation }));
        setPhase("speaking");
        await speak(r.translation, staff.locale, slow);
      }
    } catch (err) {
      setNote(<><Warning size={28} /> {(err as Error).message}</>);
    } finally {
      if (id === run.current) setPhase("idle");
    }
  };

  const playSample = async () => {
    if (phase !== "idle") return stop();
    if (patientLang === "ta") return;
    const id = ++run.current;
    const sample = SAMPLES[patientLang];
    const alive = () => id === run.current;
    const say = async (text: string, locale: string) => {
      setPhase("speaking");
      await speak(text, locale, slow);
    };
    setEx(EMPTY);
    setRecap("");
    setNote(<Play size={28} />);
    await say(patient.strings.welcome, patient.locale);
    for (const step of sample.steps) {
      if (!alive()) return;
      if (step.kind === "noisy") {
        setNote(<SpeakerOff size={28} />);
        await say(noisyStaffLine, staff.locale);
        setNote(<Play size={28} />);
      } else if (step.kind === "staff") {
        setPhase("listening");
        await new Promise((r) => setTimeout(r, 700));
        setEx((e) => ({ ...e, staffText: step.text, patientMeaning: step.patientMeaning, coaching: step.coaching, patientText: "", staffMeaning: "" }));
        await say(step.text, staff.locale);
        if (!alive()) return;
        await say(step.patientMeaning, patient.locale);
        if (!alive()) return;
        await say(step.coaching, patient.locale);
        if (step.nudge && alive()) await say(step.nudge, patient.locale);
      } else {
        setPhase("listening");
        await new Promise((r) => setTimeout(r, 600));
        setEx((e) => ({ ...e, patientText: step.text }));
        await say(step.text, patient.locale);
        if (!alive()) return;
        if (step.readback) {
          setPhase("translating");
          await say(step.readback, patient.locale);
          await say(YES[patientLang], patient.locale);
        }
        if (step.staffMeaning) {
          setEx((e) => ({ ...e, staffMeaning: step.staffMeaning }));
          await say(step.staffMeaning, staff.locale);
        }
      }
    }
    if (!alive()) return;
    setRecap(sample.recap);
    setNote(null);
    await say(sample.recap, patient.locale);
    setPhase("idle");
  };

  const replayRecap = async () => {
    if (phase !== "idle" || !recap) return;
    setPhase("speaking");
    await speak(recap, patient.locale, slow);
    setPhase("idle");
  };

  const repeat = async () => {
    if (phase !== "idle" || !ex.patientMeaning) return;
    setPhase("speaking");
    await speak(ex.patientMeaning, patient.locale, slow);
    setPhase("idle");
  };

  const label = (p: Phase) => (p === "idle" ? "" : patient.strings[p]);

  if (!speechSupported()) {
    return <main className="app"><p className="warn">Please open in Chrome on Android. / कृपया Chrome खोलें।</p></main>;
  }

  const staffLive = phase === "listening" && (ex.staffText === "" || ex.patientText !== "");
  const patientLive = phase === "listening" && !staffLive;

  const Wave = () => <span className="wave" aria-hidden="true"><i /><i /><i /><i /><i /></span>;

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <div className="logo"><span><Mic size={20} /></span></div>
          <div><b>Bhasha<i>Flow</i></b><small>Clinic voice interpreter</small></div>
        </div>
        <div className="pair" aria-live="polite">
          <span className="chip"><span className="dot a" />{staff.native}</span>
          <span className="swap"><Swap size={14} /></span>
          <span className="chip">
            <span className="dot e" />
            <select aria-label="Patient language" value={patientLang} disabled={phase !== "idle"}
              onChange={(e) => setPatientLang(e.target.value as Lang)}>
              {(["hi", "te"] as Lang[]).map((l) => <option key={l} value={l}>{LANGS[l].native}</option>)}
            </select>
          </span>
        </div>
      </header>

      <main className="main">
        <section className={`panel staff ${staffLive ? "live" : ""}`}>
          <div className="phead">
            <div className="ptitle">
              <strong>{staff.native}</strong>
              {staffLive && <span className="badge a"><Wave />{staff.strings.listening}</span>}
            </div>
          </div>
          <div className="pbody">
            <p className="big">
              {ex.staffText || <span className="empty">…</span>}
              {staffLive && <span className="cursor" />}
            </p>
            {ex.staffMeaning && <p className="sub">{ex.staffMeaning}</p>}
          </div>
        </section>

        <section className={`panel patient ${patientLive ? "live" : ""}`}>
          <div className="phead">
            <div className="ptitle">
              <strong>{patient.native}</strong>
              {patientLive && <span className="badge e"><Wave />{patient.strings.listening}</span>}
              {phase === "speaking" && <span className="badge e"><Speaker size={14} />{patient.strings.speaking}</span>}
              {phase === "translating" && <span className="badge e"><Swap size={14} />{patient.strings.translating}</span>}
            </div>
            <button className="iconbtn" onClick={repeat} aria-label="Repeat"><Speaker size={18} /></button>
          </div>
          <div className="pbody">
            <p className="big">{ex.patientMeaning || <span className="empty">…</span>}</p>
            {ex.coaching && <p className="coach"><Chat size={26} /><span>{ex.coaching}</span></p>}
            {ex.patientText && <p className="sub">{ex.patientText}</p>}
          </div>
        </section>

        {note && <p className="note">{note}</p>}
        {recap && (
          <button className="recap" onClick={replayRecap} aria-label="Replay recap">
            <Speaker size={28} /><Pill size={28} /><span>{recap}</span>
          </button>
        )}
        {debug && <p className="debug">{Object.entries(voices).map(([l, ok]) => `${l} ${ok ? "yes" : "NO"}`).join("  ")}</p>}
      </main>

      <footer className="dock-wrap">
        <div className="dock">
          <button className={`dbtn ${slow ? "on" : ""}`} onClick={() => setSlow((v) => !v)} aria-label="Slow" aria-pressed={slow}>
            <Hourglass size={24} />
          </button>
          <button className="dbtn a" onClick={playSample} aria-label="Play sample conversation"><Play size={24} /></button>
          <div className={`herowrap ${phase === "listening" ? "live" : ""}`}>
            <span className="ring r2" /><span className="ring r1" />
            <button className={`hero ${phase === "idle" ? "" : "busy"}`} onClick={start} aria-label="Microphone">
              {phase === "idle" ? <Mic size={32} /> : <Stop size={30} />}
            </button>
          </div>
          <button className="dbtn i" onClick={repeat} aria-label="Repeat"><Repeat size={24} /></button>
          <button className="dbtn g" onClick={stop} aria-label={patient.strings.done}><Check size={24} /></button>
        </div>
      </footer>
    </div>
  );
}
