import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { geminiEnabled, geminiJson } from "./gemini";
import { heuristicGrade, heuristicParse, type ParsedListing } from "./parse-heuristic";

const MODEL = "claude-opus-5-5";

/** Last reason a Claude call fell back to the rules (status and error type only; never contains the key). */
export let lastAiError: string | null = null;
export function noteAiError(where: string, e: unknown) {
  const err = e as { status?: number; error?: { error?: { type?: string; message?: string } }; message?: string };
  const detail = err?.error?.error;
  lastAiError = `${where}: ${err?.status ?? ""} ${detail?.type ?? ""} ${(detail?.message ?? err?.message ?? String(e)).slice(0, 180)}`.replace(/\s+/g, " ").trim();
  console.error("[ai]", lastAiError);
}

const claudeKey = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
export const aiEnabled = () => claudeKey() || geminiEnabled();
export type AiSource = "claude" | "gemini" | "rules";

/** After a billing or key error, skip Claude for 10 minutes so pages stay fast. */
let claudeOffUntil = 0;

/** Try Claude, then Gemini. Returns null if neither is set up or both fail (callers then use the rules). */
export async function tryAi<T>(where: string, claude: () => Promise<T | null>, gemini: () => Promise<T | null>): Promise<{ value: T; source: "claude" | "gemini" } | null> {
  if (claudeKey() && Date.now() > claudeOffUntil) {
    try {
      const v = await claude();
      if (v) return { value: v, source: "claude" };
    } catch (e) {
      noteAiError(`${where} (Claude)`, e);
      if (/credit balance|authentication|invalid x-api-key|\b401\b/i.test(lastAiError ?? "")) claudeOffUntil = Date.now() + 10 * 60_000;
    }
  }
  if (geminiEnabled()) {
    try {
      const v = await gemini();
      if (v) return { value: v, source: "gemini" };
    } catch (e) {
      noteAiError(`${where} (Gemini)`, e);
    }
  }
  return null;
}

let _client: Anthropic | null = null;
const client = () => (_client ??= new Anthropic());

const CATEGORY_ENUM = z.enum(["bread", "pastry", "tomato", "vegetables", "fruit", "prepared_meal", "dairy", "meat", "fish", "packaged"]);

const ListingSchema = z.object({
  item: z.string().describe("Short English product name, e.g. 'Tomatoes, soft' or 'Agege bread'"),
  category: CATEGORY_ENUM,
  qty: z.number().describe("Number of units"),
  unit: z.string().describe("Singular unit: crate, basket, bag, loaf, piece, pack, bunch, tub, kg, bundle"),
  unitKg: z.number().describe("Approximate kg per unit (Lagos market sizes: tomato crate ≈ 25 kg, pepper basket ≈ 12 kg, loaf ≈ 0.8 kg)"),
  originalPrice: z.number().describe("Normal full price per unit in naira. If the seller did not say, estimate a typical Lagos price."),
  deadlineHour: z.number().describe("Hour of day (0-23, local) the stock must be collected by"),
  condition: z.enum(["fresh", "soft", "tier2_only"]).describe("tier2_only = only fit for animal feed or compost"),
  containsMeat: z.boolean().describe("True if the food contains or is contaminated with meat or fish"),
  storage: z.enum(["ambient", "chilled", "frozen"]),
  language: z.string().describe("Language of the message: English, Pidgin, Yoruba, Hausa or Igbo"),
  notes: z.string().describe("One short sentence noting any assumption you made"),
});

const SYSTEM = `You turn messages from Lagos food sellers (market traders, bakers, food vendors) into a structured surplus listing.
Messages are short and informal, often in Nigerian Pidgin, Yoruba or mixed English. Examples of phrasing:
"20 crate tomato, soft small, must go before 6" · "bread remain 40, abeg make dem carry am before 8" · "ata rodo meji basket, e don ripe".
Rules: "before 6" at a market means 6pm unless they say morning. If no deadline is given, assume 4 hours from the current time.
If the seller does not state a price, estimate the usual full (not discounted) Lagos price per unit; the platform applies the markdown.
Mark condition tier2_only only when the seller says the food is for animals/compost or is clearly spoiling.`;

export async function parseListing(text: string, nowHour: number): Promise<ParsedListing & { source: AiSource }> {
  const prompt = `Current local hour: ${nowHour}:00.\nSeller message:\n${text}`;
  const out = await tryAi(
    "parseListing",
    async () => {
      const res = await client().beta.messages.parse({
        model: MODEL,
        max_tokens: 2000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low", format: betaZodOutputFormat(ListingSchema) },
        system: SYSTEM,
        messages: [{ role: "user", content: prompt }],
      });
      if (res.stop_reason === "refusal" || !res.parsed_output) throw new Error("no parse");
      return res.parsed_output;
    },
    () => geminiJson(ListingSchema, { system: SYSTEM, text: prompt }),
  );
  return out ? { ...out.value, source: out.source } : { ...heuristicParse(text, nowHour), source: "rules" };
}

const GradeSchema = z.object({
  item: z.string().describe("What food is in the photo"),
  grade: z.enum(["fresh", "soft", "tier2_only"]).describe("fresh = sell normally; soft = sell today at a discount; tier2_only = animal feed/compost only"),
  confidence: z.number().describe("0 to 1"),
  notes: z.string().describe("One sentence a market trader would understand, explaining the grade"),
  safetyFlag: z.boolean().describe("True if mould, rot, pests, or anything unsafe for people is visible"),
});

export type Grade = z.infer<typeof GradeSchema> & { source: AiSource };

export async function gradePhoto(
  dataUrl: string,
  features: { brownRatio: number; darkRatio: number; saturation: number; brightness: number },
): Promise<Grade> {
  const fallback = (): Grade => ({ item: "Produce", safetyFlag: false, ...heuristicGrade(features), source: "rules" });
  const m = dataUrl.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/);
  if (!m) return fallback();
  const ask = "Grade the freshness of this food for a surplus-food marketplace in Lagos.";
  const out = await tryAi(
    "gradePhoto",
    async () => {
      const res = await client().beta.messages.parse({
        model: MODEL,
        max_tokens: 2000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low", format: betaZodOutputFormat(GradeSchema) },
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: m[1] as "image/jpeg", data: m[2] } },
              { type: "text", text: ask },
            ],
          },
        ],
      });
      return res.stop_reason === "refusal" ? null : (res.parsed_output ?? null);
    },
    () => geminiJson(GradeSchema, { text: ask, image: { mimeType: m[1], data: m[2] } }),
  );
  return out ? { ...out.value, source: out.source } : fallback();
}
