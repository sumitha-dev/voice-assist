import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadPhrases, postRecap, postTurnSafe } from "./api";
import { Check, CheckCircle, Chat, Clock, MicHero, PlayCircle,  Hourglass, Mic, Phone, Pill, Play, Repeat, Speaker, SpeakerOff, Stop, Swap, Warning } from "./Icons";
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
const STAFF_LANGS: Lang[] = ["ta", "te", "hi"];
const PATIENT_LANGS: Lang[] = ["hi", "te", "ta"];

export default function App() {
  const [patientLang, setPatientLang] = useState<Lang>("hi");
  const [staffLang, setStaffLang] = useState<Lang>("ta");
  const [phase, setPhase] = useState<Phase>("idle");
  const [ex, setEx] = useState<Exchange>(EMPTY);
  const [slow, setSlow] = useState(false);
  const [note, setNote] = useState<ReactNode>(null);
  const run = useRef(0); // bumps on every start/stop so stale loops exit
  const listener = useRef<Listener | null>(null);
  const history = useRef<string[]>([]);
  const lastMeaning = useRef("");  // last thing spoken to the patient, for Repeat
  const replayAsked = useRef(false);
  const staffLines = useRef<string[]>([]); // what staff said, in the patient's language
  const [sampleOn, setSampleOn] = useState(false);
  const [recap, setRecap] = useState("");
  const [heardDbg, setHeardDbg] = useState("");
  const [voices, setVoices] = useState<Record<string, boolean>>({});
  const debug = new URLSearchParams(location.search).has("debug");
  const patient = LANGS[patientLang];
  const staff = LANGS[staffLang];

  useEffect(() => { void loadPhrases(); }, []);

  useEffect(() => {
    const read = () => setVoices(availableVoices(["hi-IN", "ta-IN", "te-IN"]));
    read();
    speechSynthesis.addEventListener("voiceschanged", read);
    return () => speechSynthesis.removeEventListener("voiceschanged", read);
  }, []);

  // The two sides never share a language: picking one moves the other if they would clash.
  const pickStaff = (l: Lang) => {
    setStaffLang(l);
    if (l === patientLang) setPatientLang(PATIENT_LANGS.find((x) => x !== l)!);
  };
  const pickPatient = (l: Lang) => {
    setPatientLang(l);
    if (l === staffLang) setStaffLang(STAFF_LANGS.find((x) => x !== l)!);
  };
  const swapLangs = () => {
    if (STAFF_LANGS.includes(patientLang) && PATIENT_LANGS.includes(staffLang)) {
      setStaffLang(patientLang);
      setPatientLang(staffLang);
    }
  };

  const stop = useCallback(() => {
    run.current++;
    listener.current?.cancel();
    stopSpeaking();
    replayAsked.current = false;
    setSampleOn(false);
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
      if (replayAsked.current) {
        replayAsked.current = false;
        setPhase("speaking");
        await speak(lastMeaning.current, patient.locale, slow);
        if (id !== run.current) return null;
      }
      setPhase("listening");
      listener.current = listen(pack.locale);
      const heard = await listener.current.result;
      if (id !== run.current) return null;
      if (heard) setHeardDbg(`${pack.locale}: "${heard.transcript}"  confidence=${heard.rawConfidence}`);
      if (!heard && replayAsked.current) continue; // Repeat was tapped: loop top replays, not a silence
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

  /** Spoken recap built only from what staff said; also saved as a replayable card. */
  const giveRecap = async (id: number) => {
    if (staffLines.current.length === 0) return;
    setPhase("translating");
    const text = await postRecap(patientLang, staffLines.current);
    if (id !== run.current || !text) return;
    setRecap(text);
    setPhase("speaking");
    await speak(text, patient.locale, slow);
  };

  const done = async () => {
    const hadSession = staffLines.current.length > 0 && !sampleOn;
    stop();
    if (!hadSession) return;
    const id = ++run.current;
    try { await giveRecap(id); } finally { if (id === run.current) setPhase("idle"); }
  };

  const start = async () => {
    if (phase !== "idle") return stop(); // tap mic to interrupt
    const id = ++run.current;
    setNote(null);
    setEx(EMPTY);
    setRecap("");
    staffLines.current = [];
    history.current = [];
    try {
      setPhase("speaking");
      await speak(patient.strings.welcome, patient.locale, slow);
      while (id === run.current) {
        // 1. staff speaks
        const s = await hear(id, staffLang);
        if (!s) break;
        setPhase("translating");
        const t = await postTurnSafe({
          transcript: s.transcript, speaker: "staff", source_lang: staffLang, target_lang: patientLang,
          recognition_confidence: s.confidence, history: history.current,
        });
        if (id !== run.current) break;
        if (t.source === "fallback" || t.confidence < 0.4 || !t.translation) { await handoff(id); break; }
        history.current.push(t.normalized);
        lastMeaning.current = t.translation;
        staffLines.current.push(t.translation);
        setEx((e) => ({ ...e, staffText: s.transcript, patientMeaning: t.translation, coaching: t.suggested_reply, patientText: "", staffMeaning: "" }));
        setPhase("speaking");
        await speak(t.translation, patient.locale, slow);
        if (t.suggested_reply) await speak(t.suggested_reply, patient.locale, slow);
        if (t.nudge && id === run.current) await speak(t.nudge, patient.locale, slow);
        // 2. patient replies
        const p = await hear(id, patientLang);
        if (!p) break;
        if (patient.strings.doneWords.some((w) => p.transcript.toLowerCase().includes(w))) {
          await giveRecap(id);
          break;
        }
        setPhase("translating");
        const r = await postTurnSafe({
          transcript: p.transcript, speaker: "patient", source_lang: patientLang, target_lang: staffLang,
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
    if (patientLang === "ta" || staffLang !== "ta") return;
    const id = ++run.current;
    setSampleOn(true);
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
        lastMeaning.current = step.patientMeaning;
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
    setSampleOn(false);
    setPhase("idle");
  };

  const replayRecap = async () => {
    if (phase !== "idle" || !recap) return;
    setPhase("speaking");
    await speak(recap, patient.locale, slow);
    setPhase("idle");
  };

  /** Repeat the last line to the patient. Works idle or mid-conversation (interrupts listening, resumes after). */
  const repeat = async () => {
    if (!lastMeaning.current || sampleOn) return;
    if (phase === "idle") {
      setPhase("speaking");
      await speak(lastMeaning.current, patient.locale, slow);
      setPhase("idle");
      return;
    }
    replayAsked.current = true;
    listener.current?.cancel();
    stopSpeaking();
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
          <div><b>Voice <i>Clinic</i> Interpreter</b></div>
        </div>
        <button className="sample" onClick={playSample} aria-label="Play sample conversation"
          disabled={phase === "idle" && (staffLang !== "ta" || patientLang === "ta")}><Play size={20} /></button>
        <div className="pair" aria-live="polite">
          <span className="chip">
            <span className="dot a" />
            <select aria-label="Staff language" value={staffLang} disabled={phase !== "idle"}
              onChange={(e) => pickStaff(e.target.value as Lang)}>
              {STAFF_LANGS.map((l) => <option key={l} value={l}>{LANGS[l].native}</option>)}
            </select>
          </span>
          <button className="swap" onClick={swapLangs} disabled={phase !== "idle"} aria-label="Swap languages"><Swap size={14} /></button>
          <span className="chip">
            <span className="dot e" />
            <select aria-label="Patient language" value={patientLang} disabled={phase !== "idle"}
              onChange={(e) => pickPatient(e.target.value as Lang)}>
              {PATIENT_LANGS.map((l) => <option key={l} value={l}>{LANGS[l].native}</option>)}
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
        {debug && heardDbg && <p className="debug">{heardDbg}</p>}
        {debug && <p className="debug">{Object.entries(voices).map(([l, ok]) => `${l} ${ok ? "yes" : "NO"}`).join("  ")}</p>}
      </main>

      <footer className="dock-wrap">
        <div className="dock">
          <button className={`dbtn amber ${slow ? "on" : ""}`} onClick={() => setSlow((v) => !v)} aria-label="Slow" aria-pressed={slow} title="Slow speech">
            <Clock size={20} />
            <span className="dlabel">Slow</span>
          </button>
          <div className="herowrap">
            <span className={`ring r1 ${phase === "idle" ? "" : "live"}`} /><span className="ring r2" />
            <button className={`hero ${phase === "idle" ? "" : "busy"}`} onClick={start} aria-label="Microphone">
              {phase === "idle" ? <MicHero size={32} /> : <Stop size={30} />}
            </button>
          </div>
          <div className="herowrap">
            <button className="hero replay" onClick={repeat} aria-label="Repeat" title="Repeat" disabled={sampleOn || !ex.patientMeaning}>
              <PlayCircle size={32} />
            </button>
          </div>
          <button className="dbtn emerald" onClick={done} aria-label={patient.strings.done} title="Done and recap">
            <CheckCircle size={20} />
            <span className="dlabel">Done</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
