import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { postTurn } from "./api";
import { Check, Chat, Ear, Hourglass, Mic, Phone, Pill, Play, Repeat, Speaker, SpeakerOff, Stop, Swap, Warning } from "./Icons";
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
const ICON: Record<Phase, ReactNode> = {
  idle: <Mic size={32} />, listening: <Ear size={32} />, translating: <Swap size={32} />, speaking: <Speaker size={32} />,
};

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

  /** Listen with up to 2 noisy retries; null means give up. */
  const hear = async (id: number, lang: Lang) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (id !== run.current) return null;
      setPhase("listening");
      listener.current = listen(LANGS[lang].locale);
      const heard = await listener.current.result;
      if (id !== run.current) return null;
      if (heard && heard.transcript.trim().length > 1 && heard.confidence >= 0.4) return heard;
      setPhase("speaking");
      await speak(LANGS[lang].strings.noisy, LANGS[lang].locale, slow);
      if (attempt === 1) setNote(<><SpeakerOff size={28} /><Phone size={28} /></>);
    }
    return null;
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
        const t = await postTurn({
          transcript: s.transcript, speaker: "staff", source_lang: STAFF_LANG, target_lang: patientLang,
          recognition_confidence: s.confidence, history: history.current,
        });
        if (id !== run.current) break;
        history.current.push(t.normalized);
        setEx((e) => ({ ...e, staffText: s.transcript, patientMeaning: t.translation, coaching: t.suggested_reply }));
        setPhase("speaking");
        await speak(t.translation, patient.locale, slow);
        if (t.suggested_reply) await speak(t.suggested_reply, patient.locale, slow);
        // 2. patient replies
        // TODO(milestone 4): read-back gate when t.needs_confirmation, silence prompt after 6 s.
        const p = await hear(id, patientLang);
        if (!p) break;
        setPhase("translating");
        const r = await postTurn({
          transcript: p.transcript, speaker: "patient", source_lang: patientLang, target_lang: STAFF_LANG,
          recognition_confidence: p.confidence, history: history.current,
        });
        if (id !== run.current) break;
        setEx((e) => ({ ...e, patientText: p.transcript, staffMeaning: r.translation }));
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

  const label = (p: Phase) => (p === "idle" ? "" : (patient.strings as Record<string, string>)[p === "speaking" ? "speaking" : p]);

  if (!speechSupported()) {
    return <main className="app"><p className="warn">Please open in Chrome on Android. / कृपया Chrome खोलें।</p></main>;
  }

  return (
    <main className="app">
      <header className="status" aria-live="polite">
        <span className="status-icon">{ICON[phase]}</span>
        <span>{label(phase)}</span>
        <select aria-label="Patient language" value={patientLang} disabled={phase !== "idle"}
          onChange={(e) => setPatientLang(e.target.value as Lang)}>
          {(["hi", "te"] as Lang[]).map((l) => <option key={l} value={l}>{LANGS[l].native}</option>)}
        </select>
      </header>

      <section className="captions">
        <div className="side staff">
          <h2>{staff.native}</h2>
          <p className="big">{ex.staffText || "…"}</p>
          <p className="small">{ex.staffMeaning}</p>
        </div>
        <div className="side patient">
          <h2>{patient.native}</h2>
          <p className="big">{ex.patientMeaning || "…"}</p>
          {ex.coaching && <p className="coach"><Chat size={26} /> {ex.coaching}</p>}
          <p className="small">{ex.patientText}</p>
        </div>
      </section>

      {note && <p className="note">{note}</p>}
      {recap && (
        <button className="recap" onClick={replayRecap} aria-label="Replay recap">
          <Speaker size={28} /><Pill size={28} /><span>{recap}</span>
        </button>
      )}
      {debug && <p className="small">{Object.entries(voices).map(([l, ok]) => `${l} ${ok ? "yes" : "NO"}`).join("  ")}</p>}

      <button className={`mic ${phase}`} onClick={start} aria-label="Microphone">
        {phase === "idle" ? <Mic size={64} /> : <Stop size={64} />}
      </button>

      <footer className="bar">
        <button onClick={repeat} aria-label="Repeat"><Repeat size={36} /></button>
        <button className={slow ? "on" : ""} onClick={() => setSlow((s) => !s)} aria-label="Slow" aria-pressed={slow}><Hourglass size={36} /></button>
        <button onClick={stop} aria-label={patient.strings.done}><Check size={36} /></button>
        <button onClick={playSample} aria-label="Play sample conversation"><Play size={36} /></button>
      </footer>
    </main>
  );
}
