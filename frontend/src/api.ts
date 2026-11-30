import type { Lang } from "./languages";

export interface TurnResponse {
  heard: string;
  normalized: string;
  translation: string;
  suggested_reply: string;
  confidence: number;
  needs_confirmation: boolean;
  source: "table" | "llm" | "fallback";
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
