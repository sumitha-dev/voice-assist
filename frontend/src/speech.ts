// Thin wrappers over the browser Web Speech API. Chrome on Android is the target.

export interface Heard {
  transcript: string;
  /** Usable confidence 0..1. Chrome often reports 0 for "no score", which we treat as unknown (0.7). */
  confidence: number;
  /** What the browser actually reported, for ?debug. */
  rawConfidence: number;
}

type Rec = {
  lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: any) => void) | null; onerror: ((e: any) => void) | null; onend: (() => void) | null;
};

export function speechSupported(): boolean {
  const w = window as any;
  return !!(w.SpeechRecognition || w.webkitSpeechRecognition) && "speechSynthesis" in window;
}

export interface Listener {
  result: Promise<Heard | null>;
  cancel: () => void;
}

/** Listens once. Resolves null on silence/no-speech. Rejects only on hard errors (e.g. mic denied). */
export function listen(locale: string, silenceMs = 6000): Listener {
  const w = window as any;
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  const rec: Rec = new Ctor();
  rec.lang = locale;
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.continuous = false;

  let timer: number | undefined;
  const result = new Promise<Heard | null>((resolve, reject) => {
    let got: Heard | null = null;
    timer = window.setTimeout(() => rec.stop(), silenceMs);
    rec.onresult = (e) => {
      const alt = e.results[0][0];
      const raw = typeof alt.confidence === "number" ? alt.confidence : 0;
      got = { transcript: alt.transcript, confidence: raw > 0 ? raw : 0.7, rawConfidence: raw };
    };
    rec.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      window.clearTimeout(timer);
      reject(new Error(e.error));
    };
    rec.onend = () => {
      window.clearTimeout(timer);
      resolve(got);
    };
    rec.start();
  });
  return { result, cancel: () => { window.clearTimeout(timer); rec.abort(); } };
}

/** Speaks text; resolves when finished or cancelled. Never listen while this runs (echo). */
export function speak(text: string, locale: string, slow = false): Promise<void> {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = locale;
    u.rate = slow ? 0.7 : 1;
    const voice = speechSynthesis.getVoices().find((v) => v.lang === locale);
    if (voice) u.voice = voice;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    speechSynthesis.speak(u);
  });
}

export function stopSpeaking(): void {
  speechSynthesis.cancel();
}

/** Which of these locales have an installed TTS voice? Check on the demo phone early. */
export function availableVoices(locales: string[]): Record<string, boolean> {
  const voices = speechSynthesis.getVoices();
  return Object.fromEntries(locales.map((l) => [l, voices.some((v) => v.lang === l)]));
}
