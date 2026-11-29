import { CATEGORIES, haversineKm } from "./catalog";
import type { CategoryKey, DbState, DemandSignal, Supplier, SupplierType } from "./types";

/**
 * Demand insights (buyer searches, deals opened, reservations, purchases).
 * Every number is computed from demand_signals and batch_events; nothing is stored pre-aggregated.
 */

const D = 86400_000;
export const DEMAND_WINDOW_DAYS = 7;
export const DEMAND_RADIUS_KM = 8;
export const SIGNAL_RETENTION_DAYS = 28;
export const MAX_SIGNALS = 5000;

// ---------------------------------------------------------------- product names

/** What buyers type, mapped to one product name. Longer phrases are matched first. */
const PRODUCTS: { term: string; category?: CategoryKey; words: string[] }[] = [
  { term: "Tomatoes", category: "tomato", words: ["tomato", "tomatoes", "tomatos", "tomatoe", "tomatto"] },
  { term: "Peppers", category: "vegetables", words: ["pepper", "peppers", "tatashe", "rodo", "shombo", "ata rodo", "scotch bonnet"] },
  { term: "Onions", category: "vegetables", words: ["onion", "onions", "alubosa"] },
  { term: "Leafy greens", category: "vegetables", words: ["ugwu", "ugu", "ewedu", "efo", "spinach", "greens", "vegetable", "vegetables", "veg"] },
  { term: "Yam", category: "vegetables", words: ["yam", "yams", "isu"] },
  { term: "Plantain", category: "fruit", words: ["plantain", "plantains", "dodo", "ogede"] },
  { term: "Bananas", category: "fruit", words: ["banana", "bananas"] },
  { term: "Oranges", category: "fruit", words: ["orange", "oranges"] },
  { term: "Pineapple", category: "fruit", words: ["pineapple", "pineapples"] },
  { term: "Watermelon", category: "fruit", words: ["watermelon"] },
  { term: "Pawpaw", category: "fruit", words: ["pawpaw", "papaya"] },
  { term: "Bread", category: "bread", words: ["bread", "agege", "loaf", "loaves"] },
  { term: "Puff-puff", category: "pastry", words: ["puff puff", "puff-puff", "puffpuff", "puff"] },
  { term: "Meat pies", category: "pastry", words: ["meat pie", "meat pies", "meatpie"] },
  { term: "Sardine rolls", category: "pastry", words: ["sardine roll", "sardine rolls", "sardine"] },
  { term: "Cake & doughnuts", category: "pastry", words: ["cake", "cakes", "doughnut", "doughnuts", "donut", "chin chin"] },
  { term: "Jollof rice", category: "prepared_meal", words: ["jollof"] },
  { term: "Fried rice", category: "prepared_meal", words: ["fried rice"] },
  { term: "Moi moi", category: "prepared_meal", words: ["moi moi", "moimoi", "moin moin", "moin-moin"] },
  { term: "Amala & soup", category: "prepared_meal", words: ["amala", "egusi", "soup", "eba", "pounded yam"] },
  { term: "Beans", category: "prepared_meal", words: ["ewa agoyin", "agoyin", "beans", "ewa"] },
  { term: "Cooked rice", category: "prepared_meal", words: ["rice", "food", "meal"] },
  { term: "Yoghurt", category: "dairy", words: ["yoghurt", "yogurt", "yoghurts"] },
  { term: "Milk", category: "dairy", words: ["milk"] },
  { term: "Eggs", words: ["egg", "eggs", "crate of eggs"] },
  { term: "Chicken", category: "meat", words: ["chicken", "turkey", "meat", "beef", "goat meat"] },
  { term: "Fish", category: "fish", words: ["fish", "catfish", "titus", "mackerel", "tilapia"] },
  { term: "Garri", category: "packaged", words: ["garri", "gari"] },
];

const WORDS = PRODUCTS.flatMap((p) => p.words.map((w) => ({ w, p })));
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MATCHERS = WORDS.map(({ w, p }) => ({ re: new RegExp(`(^|[^a-z])${escape(w)}([^a-z]|$)`), p }));

/** "abeg agege bread" -> { term: "Bread", category: "bread" }. Unknown words are kept, tidied. */
export function canonical(raw: string): { term: string; category?: CategoryKey } | null {
  const s = String(raw ?? "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 40);
  if (s.length < 3) return null;
  // The first product named wins ("jollof rice & plantain" is jollof); ties go to the longer phrase.
  let best: { at: number; len: number; p: (typeof PRODUCTS)[number] } | null = null;
  for (const m of MATCHERS) {
    const hit = m.re.exec(s);
    if (!hit) continue;
    const at = hit.index + hit[1].length;
    const len = hit[0].length - hit[1].length - hit[2].length;
    if (!best || at < best.at || (at === best.at && len > best.len)) best = { at, len, p: m.p };
  }
  if (best) return { term: best.p.term, category: best.p.category };
  const tidy = s.replace(/[^a-z0-9 '\-&]/g, "").trim();
  if (tidy.length < 3) return null;
  return { term: tidy.charAt(0).toUpperCase() + tidy.slice(1) };
}

const CATEGORY_TERM: Record<CategoryKey, string> = {
  bread: "Bread",
  pastry: "Sardine rolls",
  tomato: "Tomatoes",
  vegetables: "Peppers",
  fruit: "Bananas",
  prepared_meal: "Jollof rice",
  dairy: "Yoghurt",
  meat: "Chicken",
  fish: "Fish",
  packaged: "Garri",
};

export function emojiFor(term: string, category?: CategoryKey) {
  const special: Record<string, string> = { Plantain: "🍌", Onions: "🧅", Eggs: "🥚", Yam: "🍠", "Puff-puff": "🍩", "Cake & doughnuts": "🍩", "Moi moi": "🫘", Beans: "🫘", Pineapple: "🍍", Watermelon: "🍉", Oranges: "🍊", "Leafy greens": "🥬", Milk: "🥛" };
  return special[term] ?? (category ? CATEGORIES[category].emoji : "🔎");
}

/** Which kinds of food each type of seller could realistically list. */
const CAN_SELL: Record<SupplierType, (c?: CategoryKey) => boolean> = {
  bakery: (c) => c === "bread" || c === "pastry",
  market_trader: (c) => !c || c === "tomato" || c === "vegetables" || c === "fruit",
  restaurant: (c) => c === "prepared_meal" || c === "pastry",
  supermarket: (c) => c !== "prepared_meal",
};

// ---------------------------------------------------------------- insights

export interface WantedRow {
  term: string;
  emoji: string;
  category?: CategoryKey;
  searches: number;
  views: number;
  bought: number;
  unmet: number;
  score: number;
  trendPct: number | null;
}

export interface UnmetRow {
  term: string;
  emoji: string;
  category?: CategoryKey;
  count: number;
  people: number;
  zones: string[];
  lastAt: number;
}

export interface DemandRec {
  kind: "list_new" | "convert" | "list_early";
  term: string;
  emoji: string;
  title: string;
  detail: string;
}

export interface DemandInsights {
  scope: "near" | "city";
  radiusKm: number;
  windowDays: number;
  includesSample: boolean;
  totals: { searches: number; unmet: number; views: number; bought: number; people: number };
  wanted: WantedRow[];
  unmet: UnmetRow[];
  funnel: { views: number; orders: number } | null;
  recommendations: DemandRec[];
}

export function computeDemand(s: DbState, supplierId: string | "all", now: number): DemandInsights {
  const sup = supplierId === "all" ? null : s.suppliers.find((x) => x.id === supplierId) ?? null;
  const from = now - DEMAND_WINDOW_DAYS * D;
  const prevFrom = from - DEMAND_WINDOW_DAYS * D;
  const near = (p: { lat: number; lng: number }) => !sup || haversineKm(sup, p) <= DEMAND_RADIUS_KM;
  const supplierById = new Map(s.suppliers.map((x) => [x.id, x]));
  const batchById = new Map(s.batches.map((b) => [b.id, b]));

  const sig = s.signals.filter((x) => x.at >= prevFrom && x.at <= now && near(x));
  const cur = sig.filter((x) => x.at >= from);
  const prev = sig.filter((x) => x.at < from);

  // Reservations and purchases near this seller, by product.
  const termOfEvent = (batchId: string, category: CategoryKey) => {
    const b = batchById.get(batchId);
    return (b && canonical(b.item)) || { term: CATEGORY_TERM[category], category };
  };
  const evNear = s.events.filter((e) => {
    if (e.at < prevFrom || e.at > now || (e.type !== "collected" && e.type !== "reserved") || e.tier !== 1) return false;
    const es = supplierById.get(e.supplierId);
    return !!es && near(es);
  });

  type Acc = { term: string; category?: CategoryKey; searches: number; views: number; bought: number; unmet: number; prevScore: number };
  const rows = new Map<string, Acc>();
  const row = (term: string, category?: CategoryKey) => {
    let r = rows.get(term);
    if (!r) rows.set(term, (r = { term, category, searches: 0, views: 0, bought: 0, unmet: 0, prevScore: 0 }));
    if (!r.category && category) r.category = category;
    return r;
  };
  const W = { search: 1, view: 1.5, bought: 3 };
  for (const x of cur) {
    const r = row(x.term, x.category);
    if (x.kind === "search") {
      r.searches++;
      if (!x.results) r.unmet++;
    } else r.views++;
  }
  for (const x of prev) row(x.term, x.category).prevScore += x.kind === "search" ? W.search : W.view;
  for (const e of evNear) {
    const { term, category } = termOfEvent(e.batchId, e.category);
    if (e.type !== "collected") continue;
    if (e.at >= from) row(term, category).bought++;
    else row(term, category).prevScore += W.bought;
  }

  const wanted: WantedRow[] = [...rows.values()]
    .map((r) => {
      const score = r.searches * W.search + r.views * W.view + r.bought * W.bought;
      return {
        term: r.term,
        category: r.category,
        emoji: emojiFor(r.term, r.category),
        searches: r.searches,
        views: r.views,
        bought: r.bought,
        unmet: r.unmet,
        score: Math.round(score),
        trendPct: r.prevScore >= 3 ? Math.round(((score - r.prevScore) / r.prevScore) * 100) : null,
      };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  // Searched for, nothing found.
  const unmetMap = new Map<string, { term: string; category?: CategoryKey; count: number; people: Set<string>; zones: Map<string, number>; lastAt: number }>();
  for (const x of cur) {
    if (x.kind !== "search" || x.results) continue;
    let u = unmetMap.get(x.term);
    if (!u) unmetMap.set(x.term, (u = { term: x.term, category: x.category, count: 0, people: new Set(), zones: new Map(), lastAt: 0 }));
    u.count++;
    u.people.add(x.actor);
    u.zones.set(x.zone, (u.zones.get(x.zone) ?? 0) + 1);
    u.lastAt = Math.max(u.lastAt, x.at);
  }
  const unmet: UnmetRow[] = [...unmetMap.values()]
    .filter((u) => u.count >= 2)
    .map((u) => ({
      term: u.term,
      category: u.category,
      emoji: emojiFor(u.term, u.category),
      count: u.count,
      people: u.people.size,
      zones: [...u.zones.entries()].sort((a, b) => b[1] - a[1]).map(([z]) => z).slice(0, 3),
      lastAt: u.lastAt,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  // This seller's own listings: opened → reserved → collected.
  let funnel: DemandInsights["funnel"] = null;
  if (sup) {
    const ev = s.events.filter((e) => e.supplierId === sup.id && e.at >= from && e.at <= now && e.tier === 1);
    funnel = {
      views: cur.filter((x) => x.kind === "view" && x.supplierId === sup.id).length,
      orders: ev.filter((e) => e.type === "collected").length,
    };
  }

  const recommendations = sup ? recommend(s, sup, wanted, unmet, cur, now) : [];
  const people = new Set(cur.map((x) => x.actor)).size;

  return {
    scope: sup ? "near" : "city",
    radiusKm: DEMAND_RADIUS_KM,
    windowDays: DEMAND_WINDOW_DAYS,
    includesSample: cur.some((x) => x.actor.startsWith("seed:")),
    totals: {
      searches: cur.filter((x) => x.kind === "search").length,
      unmet: cur.filter((x) => x.kind === "search" && !x.results).length,
      views: cur.filter((x) => x.kind === "view").length,
      bought: wanted.reduce((a, r) => a + r.bought, 0),
      people,
    },
    wanted,
    unmet,
    funnel,
    recommendations,
  };
}

function recommend(s: DbState, sup: Supplier, wanted: WantedRow[], unmet: UnmetRow[], cur: DemandSignal[], now: number): DemandRec[] {
  const fits = CAN_SELL[sup.type];
  // What this seller already sells (live or in the last 2 weeks, plus production history).
  const sells = new Set<string>();
  for (const b of s.batches) if (b.supplierId === sup.id && b.listedAt > now - 14 * D) sells.add(canonical(b.item)?.term ?? "");
  for (const p of s.production) if (p.supplierId === sup.id) sells.add(canonical(p.sku)?.term ?? "");
  const listingNow = new Set(s.batches.filter((b) => b.supplierId === sup.id && !b.terminal).map((b) => canonical(b.item)?.term ?? ""));

  const out: DemandRec[] = [];
  for (const u of unmet) {
    if (!fits(u.category) || listingNow.has(u.term)) continue;
    out.push({
      kind: "list_new",
      term: u.term,
      emoji: u.emoji,
      title: `List ${u.term.toLowerCase()}`,
      detail: `${u.count} searches near you this week found nothing${u.zones.length ? ` (mostly ${u.zones.slice(0, 2).join(" and ")})` : ""}. ${sells.has(u.term) ? "You sell this, so post your leftovers." : "If you stock it, you'd be the only one listing it."}`,
    });
  }
  for (const w of wanted) {
    if (!sells.has(w.term)) continue;
    const opened = cur.filter((x) => x.kind === "view" && x.supplierId === sup.id && x.term === w.term).length;
    if (opened >= 6 && w.bought / opened < 0.25) {
      out.push({
        kind: "convert",
        term: w.term,
        emoji: w.emoji,
        title: `Help your ${w.term.toLowerCase()} sell`,
        detail: `Buyers opened your ${w.term.toLowerCase()} ${opened} times this week but only ${w.bought} bought. A clear photo, or listing earlier while the price is higher, usually helps.`,
      });
    } else if (w.searches >= 8 && !listingNow.has(w.term)) {
      out.push({
        kind: "list_early",
        term: w.term,
        emoji: w.emoji,
        title: `${w.term} is in demand near you`,
        detail: `${w.searches} searches this week. Post today's leftovers early in the afternoon so buyers can plan their pickup.`,
      });
    }
  }
  return out.slice(0, 3);
}

/** Drop old signals so the table stays small. */
export function pruneSignals(s: DbState, now: number) {
  const cutoff = now - SIGNAL_RETENTION_DAYS * D;
  if (s.signals.some((x) => x.at < cutoff)) s.signals = s.signals.filter((x) => x.at >= cutoff);
  if (s.signals.length > MAX_SIGNALS) s.signals = s.signals.slice(-MAX_SIGNALS);
}
