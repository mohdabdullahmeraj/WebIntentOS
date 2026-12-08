import { GoogleGenAI } from "@google/genai";

// LLM adapter. Everything provider-specific lives here, so swapping to
// Claude / OpenAI / Ollama is a one-file change.

// Tried in order; on "model not found" or rate-limit (free tier) we fall through to the next.
const MODELS = (process.env.GEMINI_MODEL || "gemini-3.5-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite")
  .split(",").map((s) => s.trim()).filter(Boolean);

export const LLM_MODEL = MODELS[0];
export let lastModelUsed = LLM_MODEL;

export function llmConfigured() {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
}

let client: GoogleGenAI | null = null;
let clientKey = "";

function isSkippable(e: unknown) {
  const m = String((e as Error)?.message ?? e);
  return /\b(404|429|503)\b|NOT_FOUND|RESOURCE_EXHAUSTED|UNAVAILABLE|overloaded|timed? ?out|abort|\b50[04]\b/i.test(m);
}

export async function generateJSON(system: string, user: string): Promise<unknown> {
  if (!llmConfigured()) throw new Error("GEMINI_API_KEY is not set");
  // Rebuild the client if the key in .env.local changed (Next reloads env without a restart).
  const key = process.env.GEMINI_API_KEY!.trim();
  if (!client || key !== clientKey) {
    client = new GoogleGenAI({ apiKey: key });
    clientKey = key;
  }
  let lastErr: unknown;
  for (const model of MODELS) {
    try {
      const res = await client.models.generateContent({
        model,
        contents: user,
        config: {
          systemInstruction: system,
          responseMimeType: "application/json",
          temperature: 0.1,
          // Planning is structured output; deep "thinking" mostly adds latency.
          thinkingConfig: { thinkingLevel: "low" as never },
          httpOptions: { timeout: Number(process.env.GEMINI_TIMEOUT_MS) || 12000 },
        },
      });
      lastModelUsed = model;
      const text = res.text ?? "";
      try {
        return JSON.parse(text);
      } catch {
        const m = text.match(/\{[\s\S]*\}/);
        if (m) return JSON.parse(m[0]);
        throw new Error("LLM returned non-JSON output");
      }
    } catch (e) {
      lastErr = e;
      if (!isSkippable(e)) break;
    }
  }
  throw lastErr;
}
