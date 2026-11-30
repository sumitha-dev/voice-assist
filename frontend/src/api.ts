import type { Lang } from "./languages";

export interface TurnResponse {
  heard: string;
  normalized: string;
  translation: string;
  suggested_reply: string;
  confidence: number;
  needs_confirmation: boolean;
  source: "table" | "llm" | "fallback";
  nudge?: string;
}

export async function postTurn(body: {
  transcript: string;
  speaker: "staff" | "patient";
  source_lang: Lang;
  target_lang: Lang;
  recognition_confidence: number;
  history: string[];
}): Promise<TurnResponse> {
  const r = await fetch("/api/turn", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`turn failed: ${r.status}`);
  return r.json();
}

// ---- Offline fallback: server phrase table cached in the browser.
interface PhraseRow { source: Lang; text: string; translations: Partial<Record<Lang, string>> }
let table: PhraseRow[] = [];

export async function loadPhrases(): Promise<void> {
  try {
    const r = await fetch("/api/phrases");
    if (r.ok) table = await r.json();
  } catch { /* offline at load: fallback table stays empty */ }
}

const norm = (t: string) => t.trim().toLowerCase().replace(/[?।.,!॥]/g, "").split(/\s+/).join(" ");

function localTurn(req: Parameters<typeof postTurn>[0]): TurnResponse | null {
  const hit = table.find((r) => r.source === req.source_lang && r.text === norm(req.transcript));
  const translation = hit?.translations[req.target_lang];
  if (!translation) return null;
  return { heard: req.transcript, normalized: req.transcript, translation, suggested_reply: "",
    confidence: 1, needs_confirmation: false, source: "table" };
}

/** Never throws: API failure becomes a table hit or a `fallback` response that triggers the handoff. */
export async function postTurnSafe(req: Parameters<typeof postTurn>[0]): Promise<TurnResponse> {
  try {
    return await postTurn(req);
  } catch {
    return localTurn(req) ?? { heard: req.transcript, normalized: req.transcript, translation: "",
      suggested_reply: "", confidence: 0, needs_confirmation: true, source: "fallback" };
  }
}

/** Recap of what staff said, in the patient's language. Falls back to the last staff lines verbatim. */
export async function postRecap(patient_lang: Lang, lines: string[]): Promise<string> {
  try {
    const r = await fetch("/api/recap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ patient_lang, lines }),
    });
    if (r.ok) return (await r.json()).recap as string;
  } catch { /* fall through */ }
  return lines.slice(-2).join(" ");
}
