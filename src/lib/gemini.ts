import { z } from "zod";

/**
 * Gemini (Google) as a second AI provider, used when Claude isn't available.
 * Set GEMINI_API_KEY; GEMINI_MODEL may list models to try in order, comma-separated.
 */
export const geminiEnabled = () => !!process.env.GEMINI_API_KEY;
const MODELS = () => (process.env.GEMINI_MODEL || "gemini-2.5-flash,gemini-3.5-flash").split(",").map((m) => m.trim()).filter(Boolean);
const API = "https://generativelanguage.googleapis.com/v1beta/models";

function jsonSchema(schema: z.ZodType) {
  const s = z.toJSONSchema(schema) as Record<string, unknown>;
  delete s.$schema;
  return s;
}

/** Ask Gemini for JSON matching `schema`, optionally about one image. Throws if every model fails. */
export async function geminiJson<T>(schema: z.ZodType<T>, opts: { system?: string; text: string; image?: { mimeType: string; data: string } }): Promise<T> {
  const parts: object[] = [];
  if (opts.image) parts.push({ inlineData: opts.image });
  parts.push({ text: `${opts.text}\n\nReply with JSON only, matching this JSON Schema:\n${JSON.stringify(jsonSchema(schema))}` });
  let last: unknown;
  for (const model of MODELS()) {
    try {
      const res = await fetch(`${API}/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
        body: JSON.stringify({
          ...(opts.system ? { systemInstruction: { parts: [{ text: opts.system }] } } : {}),
          contents: [{ role: "user", parts }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.4 },
        }),
        signal: AbortSignal.timeout(25_000),
      });
      const j = (await res.json()) as { error?: { message?: string }; candidates?: { content?: { parts?: { text?: string }[] } }[] };
      if (!res.ok) throw Object.assign(new Error(j.error?.message ?? `HTTP ${res.status}`), { status: res.status });
      const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      const raw = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
      return schema.parse(Array.isArray(raw) ? raw[0] : raw);
    } catch (e) {
      last = e;
    }
  }
  throw last ?? new Error("Gemini: no model configured");
}
