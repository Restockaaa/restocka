import { createHash } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { tryAi, type AiSource } from "./ai";
import { forecastSku } from "./analytics";
import { geminiEnabled, geminiJson } from "./gemini";
import { computeDemand } from "./demand";
import type { DbState, SupplierType } from "./types";

/**
 * Tomorrow's plan: a short, specific message for one seller, built from three things only
 * ReStocka has: their own leftover history (forecast), what buyers near them looked for, and how
 * their food sold last week. The facts are computed here; Claude only turns them into words.
 */

const D = 86400_000;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MODEL = "claude-opus-5-5";

export interface AdvisorFacts {
  seller: { owner: string; business: string; type: SupplierType; zone: string };
  verb: "make" | "stock";
  tomorrow: string;
  products: { name: string; usual: number; expectedLeftover: number; suggested: number; cut: number; savingNgn: number }[];
  lastWeek: { soldToPeopleKg: number; recoveredKg: number; binnedKg: number };
  unmetNearby: { product: string; searches: number; areas: string[] }[];
  sellBetter: { product: string; detail: string }[];
  liveNow: number;
  sampleDemand: boolean;
}

const ActionSchema = z.object({
  kind: z.enum(["make_less", "make_more", "list_new", "sell_better", "recovery"]),
  title: z.string().describe("Short instruction, max 60 characters, e.g. 'Make 41 loaves of Agege bread, not 60'"),
  detail: z.string().describe("One sentence with the reason, using only numbers from the facts"),
});

const PlanSchema = z.object({
  headline: z.string().describe("One line summary for tomorrow, max 80 characters"),
  actions: z.array(ActionSchema).describe("1 to 4 actions, most valuable first"),
  whatsappEnglish: z.string().describe("The evening WhatsApp message in simple English, max 450 characters, bullet lines starting with •"),
  whatsappPidgin: z.string().describe("The same message in natural Nigerian Pidgin, max 450 characters, bullet lines starting with •"),
});

export type AdvisorPlan = z.infer<typeof PlanSchema>;

export function buildFacts(s: DbState, supplierId: string, now: number): AdvisorFacts | null {
  const sup = s.suppliers.find((x) => x.id === supplierId);
  if (!sup) return null;
  const tomorrowDate = new Date(now + D);
  const tomorrowDow = tomorrowDate.getDay();
  const tomorrow = DAYS[tomorrowDow];

  const skus = [...new Set(s.production.filter((p) => p.supplierId === supplierId).map((p) => p.sku))];
  const products = skus
    .map((sku) => {
      const f = forecastSku(s.production, supplierId, sku, now);
      const future = f.series.filter((p) => p.future);
      const expectedLeftover = future[1]?.predicted ?? future[0]?.predicted ?? 0;
      const usual = f.dow.find((d) => d.day === tomorrow.slice(0, 3))?.produced ?? 0;
      // Keep a buffer: some leftovers still sell at a markdown, so cut about 70% of the expected surplus.
      const cut = Math.round(expectedLeftover * 0.7);
      const unitCost = s.production.filter((p) => p.supplierId === supplierId && p.sku === sku).at(-1)?.unitCost ?? 0;
      return { name: sku, usual, expectedLeftover, suggested: Math.max(0, usual - cut), cut, savingNgn: Math.round(cut * unitCost) };
    })
    .filter((p) => p.usual > 0)
    .sort((a, b) => b.savingNgn - a.savingNgn);

  const ev = s.events.filter((e) => e.supplierId === supplierId && e.at > now - 7 * D && e.at <= now);
  const kg = (types: string[]) => Math.round(ev.filter((e) => types.includes(e.type)).reduce((a, e) => a + e.kg, 0));

  const demand = computeDemand(s, supplierId, now);
  return {
    seller: { owner: sup.owner, business: sup.name.split(" · ")[0], type: sup.type, zone: sup.zone },
    verb: sup.type === "bakery" || sup.type === "restaurant" ? "make" : "stock",
    tomorrow,
    products,
    lastWeek: { soldToPeopleKg: kg(["collected", "donated"]), recoveredKg: kg(["fed_to_animals", "composted"]), binnedKg: kg(["binned"]) },
    unmetNearby: demand.recommendations.filter((r) => r.kind === "list_new").map((r) => {
      const u = demand.unmet.find((x) => x.term === r.term)!;
      return { product: r.term, searches: u.count, areas: u.zones.slice(0, 2) };
    }),
    sellBetter: demand.recommendations.filter((r) => r.kind !== "list_new").map((r) => ({ product: r.term, detail: r.detail })),
    liveNow: s.batches.filter((b) => b.supplierId === supplierId && !b.terminal).length,
    sampleDemand: demand.includesSample,
  };
}

const lc = (s: string) => s.toLowerCase();
const PROPER = new Set(["agege"]);
const BULK = ["crate", "basket", "bag", "bunch", "tray"];

/** "Agege bread (large loaf)" + 41 -> "41 Agege bread"; "Tomatoes (crate)" + 36 -> "36 crates of tomatoes". */
function amount(n: number, sku: string) {
  const unit = sku.match(/\(([^)]*)\)/)?.[1]?.toLowerCase() ?? "";
  const name = sku
    .replace(/\s*\([^)]*\)/g, "")
    .split(" ")
    .map((w) => (PROPER.has(w.toLowerCase()) ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase()))
    .join(" ");
  const bulk = BULK.find((b) => unit.includes(b));
  return bulk ? `${n} ${bulk}${n === 1 ? "" : bulk.endsWith("h") ? "es" : "s"} of ${name}` : `${n} ${name}`;
}
const bare = (sku: string) => amount(2, sku).replace(/^2 /, "").replace(/ of .*/, ""); // "crates" or "Agege bread"

/** The plan without AI: same facts, fixed wording. Also the fallback if Claude is unavailable. */
export function rulesPlan(f: AdvisorFacts): AdvisorPlan {
  const actions: AdvisorPlan["actions"] = [];
  const en: string[] = [];
  const pg: string[] = [];
  for (const p of f.products.filter((x) => x.cut >= 3).slice(0, 2)) {
    const verb = f.verb === "make" ? "Make" : "Buy";
    actions.push({
      kind: "make_less",
      title: `${verb} ${amount(p.suggested, p.name)}, not ${p.usual}`,
      detail: `On recent ${f.tomorrow}s about ${p.expectedLeftover} ${bare(p.name)} were left over. Cutting ${p.cut} saves about ₦${p.savingNgn.toLocaleString("en-NG")}.`,
    });
    en.push(`• ${verb} about ${amount(p.suggested, p.name)}, not ${p.usual}. Recent ${f.tomorrow}s left about ${p.expectedLeftover} unsold.`);
    pg.push(`• ${verb} like ${amount(p.suggested, p.name)}, no pass am. The ${f.tomorrow}s wey don pass, like ${p.expectedLeftover} dey remain.`);
  }
  for (const u of f.unmetNearby.slice(0, 2)) {
    actions.push({
      kind: "list_new",
      title: `List ${lc(u.product)} if you have it`,
      detail: `Buyers near you searched for ${lc(u.product)} ${u.searches} times this week and found nothing${u.areas.length ? ` (mostly ${u.areas.join(" and ")})` : ""}.`,
    });
    en.push(`• People near ${f.seller.zone} searched for ${lc(u.product)} ${u.searches} times this week and found none.`);
    pg.push(`• People for ${f.seller.zone} side search ${lc(u.product)} ${u.searches} times this week, nobody get am.`);
  }
  for (const b of f.sellBetter.slice(0, 1)) {
    actions.push({ kind: "sell_better", title: `Help your ${lc(b.product)} sell`, detail: b.detail });
    en.push(`• Your ${lc(b.product)}: list it earlier and add a clear photo.`);
    pg.push(`• Your ${lc(b.product)}: post am early, put clear picture.`);
  }
  if (f.lastWeek.binnedKg >= 5 && actions.length < 4) {
    actions.push({
      kind: "recovery",
      title: "Send leftovers to farms, not the bin",
      detail: `${f.lastWeek.binnedKg} kg was thrown away last week. Leave the "if it doesn't sell" option on farms or compost so it gets collected.`,
    });
    en.push(`• ${f.lastWeek.binnedKg} kg went in the bin last week. Let farms collect what's left.`);
    pg.push(`• ${f.lastWeek.binnedKg} kg enter dustbin last week. Make farm people carry wetin remain.`);
  }
  if (!actions.length) {
    actions.push({ kind: "make_more", title: "Keep going", detail: "Nothing to change tomorrow. List any leftovers by the afternoon so buyers can plan." });
    en.push("• Nothing to change tomorrow. List leftovers by the afternoon.");
    pg.push("• Nothing to change tomorrow. Post wetin remain before evening.");
  }
  const top = actions[0];
  return {
    headline: `${f.tomorrow}: ${top.title.charAt(0).toLowerCase()}${top.title.slice(1)}`,
    actions: actions.slice(0, 4),
    whatsappEnglish: `Good evening ${f.seller.owner}. Plan for ${f.tomorrow}:\n${en.join("\n")}\n— ReStocka`,
    whatsappPidgin: `${f.seller.owner}, good evening o. For ${f.tomorrow}:\n${pg.join("\n")}\n— ReStocka`,
  };
}

const SYSTEM = `You are ReStocka's evening advisor for food sellers in Lagos (bakers, market traders, food vendors, small supermarkets).
Each evening you send one seller a short plan for tomorrow, on WhatsApp, so they waste less and sell more.
You receive FACTS as JSON. Rules:
- Use only numbers that appear in FACTS. Never invent numbers, products, places or prices.
- Most valuable action first. Usually: how much to make or buy (products), then what buyers nearby want but can't find (unmetNearby), then how to sell better (sellBetter), then recovery if food was binned.
- verb "make" means they produce it (bakery, kitchen); "stock" means they buy it in (trader, shop): say "buy" or "stock".
- Write like a helpful person who knows Lagos markets, warm but brief. No marketing language.
- The Pidgin version must be natural Nigerian Pidgin a Mile 12 trader would use, not English with a few words swapped.
- If products is empty, focus on demand and selling; don't mention forecasts.`;

let _client: Anthropic | null = null;
const client = () => (_client ??= new Anthropic());
const aiOn = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) || geminiEnabled();

const g = globalThis as unknown as { __restockaAdvice?: Map<string, { at: number; plan: AdvisorPlan; source: "claude" | "gemini" }> };
const cache = () => (g.__restockaAdvice ??= new Map());
const TTL = 6 * 3600_000;

/** Ask Claude to word the plan. Cached per seller and facts for 6 hours, so it costs one call per change. */
export async function aiPlan(f: AdvisorFacts): Promise<{ plan: AdvisorPlan; source: AiSource }> {
  if (!aiOn()) return { plan: rulesPlan(f), source: "rules" };
  const key = createHash("sha256").update(JSON.stringify(f)).digest("hex");
  const hit = cache().get(key);
  if (hit && Date.now() - hit.at < TTL) return { plan: hit.plan, source: hit.source };
  const facts = `FACTS:\n${JSON.stringify(f, null, 1)}`;
  const usable = (p: AdvisorPlan | null) => (p && p.actions.length ? { ...p, actions: p.actions.slice(0, 4) } : null);
  const out = await tryAi(
    "advisor",
    async () => {
      const res = await client().beta.messages.parse({
        model: MODEL,
        max_tokens: 3000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low", format: betaZodOutputFormat(PlanSchema) },
        system: SYSTEM,
        messages: [{ role: "user", content: facts }],
      });
      return res.stop_reason === "refusal" ? null : usable(res.parsed_output ?? null);
    },
    async () => usable(await geminiJson(PlanSchema, { system: SYSTEM, text: facts })),
  );
  if (!out) return { plan: rulesPlan(f), source: "rules" };
  cache().set(key, { at: Date.now(), plan: out.value, source: out.source });
  if (cache().size > 200) cache().delete(cache().keys().next().value!);
  return { plan: out.value, source: out.source };
}

export const advisorAiEnabled = aiOn;
