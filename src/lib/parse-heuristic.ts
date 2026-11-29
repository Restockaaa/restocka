import type { CategoryKey, Condition, Storage } from "./types";

export interface ParsedListing {
  item: string;
  category: CategoryKey;
  qty: number;
  unit: string;
  unitKg: number;
  originalPrice: number;
  deadlineHour: number; // 0-23, local, today (or tomorrow if passed)
  condition: Condition;
  containsMeat: boolean;
  storage: Storage;
  language: string;
  notes: string;
}

/** Typical full price per unit and kg per unit, Lagos, used when the seller does not state them. */
export const UNIT_DEFAULTS: Record<string, { category: CategoryKey; item: string; unit: string; unitKg: number; price: number; meat?: boolean }> = {
  tomato: { category: "tomato", item: "Tomatoes", unit: "crate", unitKg: 25, price: 45000 },
  tomatoes: { category: "tomato", item: "Tomatoes", unit: "crate", unitKg: 25, price: 45000 },
  tomatos: { category: "tomato", item: "Tomatoes", unit: "crate", unitKg: 25, price: 45000 },
  pepper: { category: "vegetables", item: "Peppers (tatashe/rodo)", unit: "basket", unitKg: 12, price: 18000 },
  tatashe: { category: "vegetables", item: "Tatashe peppers", unit: "basket", unitKg: 12, price: 18000 },
  rodo: { category: "vegetables", item: "Rodo (scotch bonnet)", unit: "basket", unitKg: 10, price: 22000 },
  onion: { category: "vegetables", item: "Onions", unit: "bag", unitKg: 25, price: 30000 },
  ugwu: { category: "vegetables", item: "Ugwu leaves", unit: "bundle", unitKg: 0.5, price: 500 },
  ewedu: { category: "vegetables", item: "Ewedu leaves", unit: "bundle", unitKg: 0.4, price: 400 },
  bread: { category: "bread", item: "Agege bread", unit: "loaf", unitKg: 0.8, price: 1200 },
  loaf: { category: "bread", item: "Agege bread", unit: "loaf", unitKg: 0.8, price: 1200 },
  loaves: { category: "bread", item: "Agege bread", unit: "loaf", unitKg: 0.8, price: 1200 },
  "meat pie": { category: "pastry", item: "Meat pies", unit: "piece", unitKg: 0.15, price: 800, meat: true },
  "sardine roll": { category: "pastry", item: "Sardine rolls", unit: "piece", unitKg: 0.12, price: 700, meat: true },
  puff: { category: "pastry", item: "Puff-puff", unit: "pack", unitKg: 0.3, price: 500 },
  banana: { category: "fruit", item: "Bananas", unit: "bunch", unitKg: 1.5, price: 2000 },
  plantain: { category: "fruit", item: "Plantain", unit: "bunch", unitKg: 4, price: 6000 },
  pawpaw: { category: "fruit", item: "Pawpaw", unit: "piece", unitKg: 1.5, price: 1500 },
  orange: { category: "fruit", item: "Oranges", unit: "basket", unitKg: 10, price: 8000 },
  jollof: { category: "prepared_meal", item: "Jollof rice", unit: "pack", unitKg: 0.45, price: 2500 },
  rice: { category: "prepared_meal", item: "Rice pack", unit: "pack", unitKg: 0.45, price: 2500 },
  amala: { category: "prepared_meal", item: "Amala & ewedu", unit: "pack", unitKg: 0.5, price: 2000 },
  yoghurt: { category: "dairy", item: "Yoghurt", unit: "tub", unitKg: 0.5, price: 1800 },
  milk: { category: "dairy", item: "Fresh milk", unit: "bottle", unitKg: 1, price: 2500 },
  chicken: { category: "meat", item: "Chicken", unit: "bird", unitKg: 1.4, price: 9500, meat: true },
  beef: { category: "meat", item: "Beef", unit: "kg", unitKg: 1, price: 7000, meat: true },
  fish: { category: "fish", item: "Fish", unit: "kg", unitKg: 1, price: 5000, meat: true },
  catfish: { category: "fish", item: "Catfish", unit: "kg", unitKg: 1, price: 4500, meat: true },
};

const UNITS: Record<string, string> = {
  crate: "crate", crates: "crate", kreet: "crate", basket: "basket", baskets: "basket", bag: "bag", bags: "bag",
  loaf: "loaf", loaves: "loaf", pack: "pack", packs: "pack", plate: "pack", plates: "pack", bunch: "bunch", bunches: "bunch",
  piece: "piece", pieces: "piece", pcs: "piece", tub: "tub", tubs: "tub", kg: "kg", kilo: "kg", bundle: "bundle", bundles: "bundle",
};

const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, thirty: 30, fifty: 50, hundred: 100, meji: 2, meta: 3, merin: 4, marun: 5, mefa: 6, ookan: 1 };

/** Offline fallback for the listing parser when no LLM key is configured. Handles English + Pidgin basics. */
export function heuristicParse(text: string, nowHour: number): ParsedListing {
  const t = text.toLowerCase();
  let key = Object.keys(UNIT_DEFAULTS).sort((a, b) => b.length - a.length).find((k) => t.includes(k));
  if (!key) key = "tomato";
  const def = UNIT_DEFAULTS[key];

  let qty = 0;
  let unit = def.unit;
  const m = t.match(/(\d+(?:\.\d+)?)\s*([a-z]+)?/);
  if (m) {
    qty = parseFloat(m[1]);
    if (m[2] && UNITS[m[2]]) unit = UNITS[m[2]];
  } else {
    const w = Object.keys(WORD_NUM).find((k) => new RegExp(`\\b${k}\\b`).test(t));
    qty = w ? WORD_NUM[w] : 1;
  }
  const unitM = t.match(new RegExp(`\\b(${Object.keys(UNITS).join("|")})\\b`));
  if (unitM) unit = UNITS[unitM[1]];

  // deadline: "before 6", "by 7pm", "till 5", "6pm", "for evening"
  let deadlineHour = Math.min(23, nowHour + 4);
  const dm = t.match(/(?:before|by|till|until|latest|b4|before\s+e\s+reach)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/) || t.match(/\b(\d{1,2})\s*(am|pm)\b/);
  if (dm) {
    let h = parseInt(dm[1], 10);
    const ap = dm[3] ?? (dm[2] && /am|pm/.test(dm[2]) ? dm[2] : undefined);
    if (ap === "pm" && h < 12) h += 12;
    else if (!ap && h >= 1 && h <= 8) h += 12; // "before 6" at a market means 6pm
    deadlineHour = h;
  } else if (/evening|tonight|night/.test(t)) deadlineHour = 19;
  else if (/afternoon/.test(t)) deadlineHour = 15;

  let condition: ParsedListing["condition"] = "fresh";
  if (/soft|don soft|ripe|overripe|bruis|small small|e go spoil|wan spoil|old|stale/.test(t)) condition = "soft";
  if (/feed|animal|pig|compost|rotten|spoil finish|mould|mold/.test(t)) condition = "tier2_only";

  // Explicit prices only: "₦500", "N500", "500 naira", "45k".
  const priceM = t.match(/(?:₦\s?|\bn(?=\d)|\bnaira\s?)(\d[\d,]*)(k\b)?|\b(\d[\d,]*)(k)?\s?naira\b|\b(\d+)(k)\b/);
  let price = def.price;
  if (priceM) {
    const raw = (priceM[1] ?? priceM[3] ?? priceM[5]).replace(/,/g, "");
    price = parseFloat(raw) * (priceM[2] || priceM[4] || priceM[6] ? 1000 : 1);
  }

  const pidgin = /\b(dey|don|wan|abeg|oga|wetin|una|sef|na)\b/.test(t);
  const yoruba = /\b(eleyi|tomati|ata|meji|meta|e jowo|o ti)\b/.test(t);

  return {
    item: def.item + (condition === "soft" && ["tomato", "vegetables", "fruit"].includes(def.category) ? ", soft" : ""),
    category: def.category,
    qty: qty || 1,
    unit,
    unitKg: unit === "kg" ? 1 : def.unitKg,
    originalPrice: price,
    deadlineHour,
    condition,
    containsMeat: !!def.meat || /meat|beef|chicken|fish|sardine/.test(t),
    storage: def.category === "dairy" || def.category === "meat" || def.category === "fish" ? "chilled" : "ambient",
    language: yoruba ? "Yoruba" : pidgin ? "Pidgin" : "English",
    notes: "Parsed by offline rules (set ANTHROPIC_API_KEY for the Claude parser).",
  };
}

/** Freshness grade from simple colour statistics computed in the browser (fallback when no vision model). */
export function heuristicGrade(f: { brownRatio: number; darkRatio: number; saturation: number; brightness: number }) {
  const score = f.brownRatio * 2.2 + f.darkRatio * 1.4 - f.saturation * 0.8;
  if (score > 0.55) return { grade: "tier2_only" as const, confidence: 0.62, notes: "Large dark/brown areas suggest spoilage. Route to animal feed or compost." };
  if (score > 0.18 || f.saturation < 0.32) return { grade: "soft" as const, confidence: 0.66, notes: "Colour is dull or uneven, typical of soft or overripe produce. Sell today." };
  return { grade: "fresh" as const, confidence: 0.7, notes: "Bright, even colour. Looks fresh." };
}
