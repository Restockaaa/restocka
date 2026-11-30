import { CATEGORIES, ZONES } from "./catalog";
import { canonical } from "./demand";
import type { Batch, BatchEvent, Buyer, CategoryKey, DbState, DemandSignal, ProductionRecord, Reservation, Supplier, User } from "./types";

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const H = 3600_000;
const D = 24 * H;

const z = (zone: string, dLat = 0, dLng = 0) => ({ zone, lat: ZONES[zone].lat + dLat, lng: ZONES[zone].lng + dLng });

export const SUPPLIERS: Supplier[] = [
  { id: "sup-tunde-yaba", name: "Tunde's Bakery · Yaba", owner: "Tunde", type: "bakery", ...z("Yaba", 0.002, 0.004), verified: true, rating: 4.7, channel: "web" },
  { id: "sup-tunde-surulere", name: "Tunde's Bakery · Surulere", owner: "Tunde", type: "bakery", ...z("Surulere"), verified: true, rating: 4.6, channel: "web" },
  { id: "sup-mama-bisi", name: "Mama Bisi Tomatoes · Mile 12", owner: "Mama Bisi", type: "market_trader", ...z("Mile 12"), verified: true, rating: 4.8, channel: "whatsapp" },
  { id: "sup-iya-basira", name: "Iya Basira Kitchen · Akoka", owner: "Iya Basira", type: "restaurant", ...z("Akoka", -0.003, -0.006), verified: true, rating: 4.5, channel: "whatsapp" },
  { id: "sup-freshmart", name: "FreshWay Mart · Ikeja", owner: "Ngozi", type: "supermarket", ...z("Ikeja"), verified: true, rating: 4.4, channel: "web" },
  { id: "sup-alhaji-musa", name: "Alhaji Musa Peppers · Mile 12", owner: "Alhaji Musa", type: "market_trader", ...z("Mile 12", 0.003, -0.004), verified: false, rating: 4.2, channel: "whatsapp" },
];

export const BUYERS: Buyer[] = [
  { id: "buy-aisha", name: "Aisha (UNILAG student)", kind: "household", ...z("Akoka"), noShows: 0 },
  { id: "buy-emeka", name: "Emeka Pig Farm · Ikorodu", kind: "pig_farm", ...z("Ikorodu"), noShows: 0 },
  { id: "buy-adunni", name: "Adunni Poultry · Ikorodu", kind: "poultry_farm", ...z("Ikorodu", 0.01, -0.02), noShows: 0 },
  { id: "buy-bsf", name: "GreenLarva BSF Compost · Agege", kind: "compost", ...z("Agege"), noShows: 0 },
  { id: "buy-foodbank", name: "Lagos community food bank", kind: "food_bank", ...z("Surulere", 0.01, 0.01), noShows: 0 },
];

type SkuDef = { supplierId: string; sku: string; category: CategoryKey; base: number; surplusMean: number; dowBoost: number[]; unitCost: number; unitKg: number; price: number };

// dowBoost index: 0=Sun … 6=Sat. Mondays over-bake (the insight the demo surfaces).
const SKUS: SkuDef[] = [
  { supplierId: "sup-tunde-yaba", sku: "Agege bread (large loaf)", category: "bread", base: 600, surplusMean: 55, dowBoost: [0.8, 1.7, 1.0, 0.9, 0.9, 0.8, 0.7], unitCost: 650, unitKg: 0.8, price: 1200 },
  { supplierId: "sup-tunde-yaba", sku: "Sardine rolls", category: "pastry", base: 200, surplusMean: 22, dowBoost: [0.9, 1.4, 1.0, 1.0, 0.9, 0.8, 0.8], unitCost: 350, unitKg: 0.12, price: 700 },
  { supplierId: "sup-tunde-surulere", sku: "Agege bread (large loaf)", category: "bread", base: 450, surplusMean: 38, dowBoost: [0.9, 1.5, 1.0, 1.0, 0.9, 0.8, 0.8], unitCost: 650, unitKg: 0.8, price: 1200 },
  { supplierId: "sup-mama-bisi", sku: "Tomatoes (crate)", category: "tomato", base: 40, surplusMean: 5, dowBoost: [0.6, 1.1, 1.0, 1.0, 1.1, 1.3, 1.0], unitCost: 28000, unitKg: 25, price: 45000 },
];

/** Local calendar date (not UTC) so weekday maths stays correct in any timezone. */
export function ymd(t: number) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function buildSeed(now = Date.now()): DbState {
  const rand = rng(42);
  const today0 = new Date(now);
  today0.setHours(0, 0, 0, 0);
  const t0 = today0.getTime();

  // ---- 56 days of production history (for the forecast) ----
  const production: ProductionRecord[] = [];
  for (const s of SKUS) {
    for (let d = 56; d >= 1; d--) {
      const day = t0 - d * D;
      const dow = new Date(day).getDay();
      const trend = 1 + (d / 56) * 0.12; // surplus slowly falling as seller learns
      const noise = 0.8 + rand() * 0.4;
      const surplus = Math.max(0, Math.round(s.surplusMean * s.dowBoost[dow] * trend * noise));
      production.push({ supplierId: s.supplierId, sku: s.sku, date: ymd(day), produced: Math.round(s.base * (0.95 + rand() * 0.1)), surplus, unitCost: s.unitCost, unitPrice: s.price });
    }
  }

  // ---- 28 days of ledger events (the honest source for every KPI) ----
  const events: BatchEvent[] = [];
  let eid = 1;
  for (const p of production) {
    const day = new Date(p.date + "T00:00:00").getTime();
    const daysAgo = Math.round((t0 - day) / D);
    if (daysAgo > 28) continue;
    const s = SKUS.find((k) => k.sku === p.sku && k.supplierId === p.supplierId)!;
    const r = CATEGORIES[s.category];
    const batchId = `hist-${p.supplierId}-${p.date}-${s.category}`;
    const listedAt = day + 17 * H;
    // Diversion improves over the pilot: weeks 1-2 bin more, later weeks sell and route more.
    const maturity = Math.min(1, (28 - daysAgo) / 21);
    const t1 = Math.round(p.surplus * (0.45 + 0.25 * maturity) * (0.9 + rand() * 0.2));
    const t2 = Math.round((p.surplus - t1) * (0.35 + 0.4 * maturity));
    const binned = Math.max(0, p.surplus - t1 - t2);
    const surplusPrice = Math.round(s.price * 0.55);
    const base = { batchId, supplierId: p.supplierId, category: s.category };
    events.push({ id: eid++, ...base, type: "listed", qty: p.surplus, kg: p.surplus * s.unitKg, valueNgn: p.surplus * surplusPrice, tier: 1, at: listedAt });
    if (t1) events.push({ id: eid++, ...base, type: "collected", qty: t1, kg: t1 * s.unitKg, valueNgn: t1 * surplusPrice, tier: 1, at: listedAt + 2 * H });
    // Most Tier-2 food is collected by a farm with a pickup code (confirmed); some is composted and logged by the seller.
    if (t2 && rand() < 0.75) events.push({ id: eid++, ...base, type: "fed_to_animals", qty: t2, kg: t2 * s.unitKg, valueNgn: Math.round(t2 * s.unitKg * r.tier2PricePerKg), tier: 2, actor: "buy-emeka", at: listedAt + 4 * H });
    else if (t2) events.push({ id: eid++, ...base, type: "composted", qty: t2, kg: t2 * s.unitKg, valueNgn: 0, tier: 2, actor: rand() < 0.5 ? "buy-bsf" : undefined, at: listedAt + 4 * H });
    if (binned) events.push({ id: eid++, ...base, type: "binned", qty: binned, kg: binned * s.unitKg, valueNgn: 0, tier: 1, at: listedAt + 5 * H });
  }

  // ---- Live batches for the demo ----
  const mk = (b: Partial<Batch> & Pick<Batch, "id" | "supplierId" | "item" | "category" | "qty" | "unit" | "unitKg" | "originalPrice">, hoursToDeadline: number): Batch => ({
    qtyRemaining: b.qty,
    listedAt: now - 30 * 60_000,
    deadline: now + hoursToDeadline * H,
    storage: CATEGORIES[b.category].requiresCold ? "chilled" : "ambient",
    condition: "fresh",
    containsMeat: CATEGORIES[b.category].isMeat,
    emoji: CATEGORIES[b.category].emoji,
    terminal: null,
    source: "web",
    ...b,
  });

  const batches: Batch[] = [
    mk({ id: "b-bread-yaba", supplierId: "sup-tunde-yaba", item: "Agege bread (large loaf)", category: "bread", qty: 48, unit: "loaf", unitKg: 0.8, originalPrice: 1200 }, 5),
    mk({ id: "b-rolls-yaba", supplierId: "sup-tunde-yaba", item: "Sardine rolls", category: "pastry", qty: 30, unit: "piece", unitKg: 0.12, originalPrice: 700, containsMeat: true }, 3),
    mk({ id: "b-tomato-bisi", supplierId: "sup-mama-bisi", item: "Tomatoes, soft (crate)", category: "tomato", qty: 6, unit: "crate", unitKg: 25, originalPrice: 45000, condition: "soft", source: "whatsapp" }, 4),
    mk({ id: "b-tatashe", supplierId: "sup-alhaji-musa", item: "Tatashe peppers (basket)", category: "vegetables", qty: 4, unit: "basket", unitKg: 12, originalPrice: 18000, source: "whatsapp" }, 9),
    mk({ id: "b-jollof", supplierId: "sup-iya-basira", item: "Jollof rice & plantain (pack)", category: "prepared_meal", qty: 15, unit: "pack", unitKg: 0.45, originalPrice: 2500, cookedAt: now - 2 * H, containsMeat: false }, 3.5),
    mk({ id: "b-yoghurt", supplierId: "sup-freshmart", item: "Strawberry yoghurt 500ml (use by tomorrow)", category: "dairy", qty: 36, unit: "tub", unitKg: 0.5, originalPrice: 1800 }, 20),
    mk({ id: "b-chicken", supplierId: "sup-freshmart", item: "Frozen whole chicken", category: "meat", qty: 10, unit: "bird", unitKg: 1.4, originalPrice: 9500, storage: "frozen" }, 30),
    mk({ id: "b-banana", supplierId: "sup-freshmart", item: "Ripe bananas (bunch)", category: "fruit", qty: 20, unit: "bunch", unitKg: 1.5, originalPrice: 2000 }, 14),
    mk({ id: "b-bread-sur-stale", supplierId: "sup-tunde-surulere", item: "Day-old bread (bulk, for feed)", category: "bread", qty: 50, unit: "loaf", unitKg: 0.8, originalPrice: 1200, condition: "tier2_only" }, 6),
  ];

  const events2 = [...events];
  for (const b of batches) {
    events2.push({ id: eid++, batchId: b.id, supplierId: b.supplierId, category: b.category, type: "listed", qty: b.qty, kg: b.qty * b.unitKg, valueNgn: 0, tier: 1, at: b.listedAt });
  }

  // ---- Past orders, so buyer and farm insights have a history on first login ----
  const pastBatches: Batch[] = [];
  const pastReservations: Reservation[] = [];
  const past = (
    key: string,
    daysAgo: number,
    supplierId: string,
    buyerId: string,
    item: string,
    category: CategoryKey,
    unit: string,
    unitKg: number,
    originalPrice: number,
    unitPrice: number,
    qty: number,
    tier: 1 | 2,
  ) => {
    const at = now - daysAgo * D - 4 * H;
    const id = `past-${key}`;
    pastBatches.push({
      id, supplierId, item, category, qty, qtyRemaining: 0, unit, unitKg, originalPrice,
      listedAt: at - 3 * H, deadline: at + 2 * H, storage: "ambient", condition: "fresh",
      containsMeat: false, emoji: CATEGORIES[category].emoji, terminal: "sold_out", source: "web",
    });
    pastReservations.push({
      id: `r-${id}`, batchId: id, buyerId, qty, unitPrice, amount: unitPrice * qty,
      platformFee: Math.round(unitPrice * qty * (tier === 2 ? 0.05 : 0.08)), tier, status: "collected",
      createdAt: at - H, holdExpiresAt: at - H + 15 * 60_000, paidAt: at - H + 5 * 60_000,
      collectedAt: at, collectedQty: qty, pickupCode: "000000", paymentRef: tier === 2 ? "INV-PAST" : "DEMO-PAST", failedAttempts: 0,
    });
  };
  // Aisha, student buyer
  past("a1", 2, "sup-tunde-yaba", "buy-aisha", "Agege bread (large loaf)", "bread", "loaf", 0.8, 1200, 600, 2, 1);
  past("a2", 4, "sup-iya-basira", "buy-aisha", "Jollof rice & plantain (pack)", "prepared_meal", "pack", 0.45, 2500, 1500, 2, 1);
  past("a3", 6, "sup-mama-bisi", "buy-aisha", "Tomatoes, soft (basket)", "tomato", "basket", 5, 9000, 4000, 1, 1);
  past("a4", 9, "sup-tunde-yaba", "buy-aisha", "Sardine rolls", "pastry", "piece", 0.12, 700, 350, 4, 1);
  past("a5", 13, "sup-freshmart", "buy-aisha", "Ripe bananas (bunch)", "fruit", "bunch", 1.5, 2000, 1100, 1, 1);
  past("a6", 16, "sup-iya-basira", "buy-aisha", "Jollof rice & plantain (pack)", "prepared_meal", "pack", 0.45, 2500, 1400, 1, 1);
  past("a7", 20, "sup-tunde-yaba", "buy-aisha", "Agege bread (large loaf)", "bread", "loaf", 0.8, 1200, 650, 3, 1);
  past("a8", 26, "sup-freshmart", "buy-aisha", "Strawberry yoghurt 500ml", "dairy", "tub", 0.5, 1800, 1100, 2, 1);
  // Emeka, pig farm (Tier 2)
  past("e1", 1, "sup-tunde-surulere", "buy-emeka", "Day-old bread (bulk, for feed)", "bread", "loaf", 0.8, 1200, 200, 55, 2);
  past("e2", 3, "sup-mama-bisi", "buy-emeka", "Tomatoes, overripe (crate)", "tomato", "crate", 25, 45000, 3000, 2, 2);
  past("e3", 8, "sup-tunde-yaba", "buy-emeka", "Day-old bread (bulk, for feed)", "bread", "loaf", 0.8, 1200, 200, 70, 2);
  past("e4", 11, "sup-alhaji-musa", "buy-emeka", "Peppers, overripe (basket)", "vegetables", "basket", 12, 18000, 1200, 3, 2);
  past("e5", 15, "sup-tunde-surulere", "buy-emeka", "Day-old bread (bulk, for feed)", "bread", "loaf", 0.8, 1200, 200, 60, 2);
  past("e6", 22, "sup-mama-bisi", "buy-emeka", "Tomatoes, overripe (crate)", "tomato", "crate", 25, 45000, 3000, 3, 2);

  return {
    users: DEMO_USERS.map((u) => ({ ...u, createdAt: now - 40 * D })),
    sessions: [],
    otps: [],
    offsetMs: 0,
    suppliers: SUPPLIERS.map((x) => ({ ...x })),
    buyers: BUYERS.map((x) => ({ ...x })),
    batches: [...batches, ...pastBatches],
    reservations: pastReservations,
    events: events2,
    standingOrders: [
      { id: "so-emeka", buyerId: "buy-emeka", categories: ["bread", "pastry", "tomato", "vegetables", "fruit"], maxKgPerWeek: 200, maxDistanceKm: 25, acceptsMeat: false, active: true },
      { id: "so-adunni", buyerId: "buy-adunni", categories: ["bread", "vegetables"], maxKgPerWeek: 120, maxDistanceKm: 25, acceptsMeat: false, active: true },
      { id: "so-bsf", buyerId: "buy-bsf", categories: ["bread", "pastry", "tomato", "vegetables", "fruit", "prepared_meal"], maxKgPerWeek: 500, maxDistanceKm: 30, acceptsMeat: true, active: true },
    ],
    production,
    signals: seedSignals(now, [...batches, ...pastBatches], rand),
    nextEventId: eid,
    log: [{ at: now, text: `Demo seeded with 9 live batches, 28 days of history and ${DEMO_USERS.length} demo accounts.`, kind: "info" }],
  };
}

/**
 * Sample buyer activity for the last 14 days, so Demand Insights has something to show before the
 * pilot runs. Every sample signal has an actor starting with "seed:", and the interface labels it.
 */
function seedSignals(now: number, batches: Batch[], rand: () => number): DemandSignal[] {
  const out: DemandSignal[] = [];
  let n = 0;
  const at = (daysAgo: number) => now - daysAgo * D - Math.floor(rand() * 10 * H) - H;
  const where = (zone: string) => ({ zone, lat: ZONES[zone].lat + (rand() - 0.5) * 0.012, lng: ZONES[zone].lng + (rand() - 0.5) * 0.012 });
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  // [what people type, zones they search from, searches per day, results found]
  const searches: [string[], string[], number, number][] = [
    [["tomatoes", "tomato", "soft tomatoes"], ["Akoka", "Yaba", "Mile 12", "Surulere"], 3.2, 2],
    [["bread", "agege bread", "agege"], ["Akoka", "Yaba", "Surulere", "Ikeja"], 3.5, 3],
    [["jollof", "jollof rice", "food"], ["Akoka", "Yaba"], 2.4, 1],
    [["pepper", "tatashe", "rodo"], ["Mile 12", "Ikeja", "Yaba"], 1.6, 1],
    [["banana", "bananas"], ["Ikeja", "Agege"], 0.8, 1],
    [["yoghurt"], ["Ikeja", "Yaba"], 0.6, 1],
    // Searched for, nothing listed:
    [["plantain", "dodo", "ripe plantain"], ["Mile 12", "Ikeja", "Agege"], 2.1, 0],
    [["onions", "onion"], ["Mile 12", "Ikeja"], 1.3, 0],
    [["puff puff", "puff-puff", "puff"], ["Yaba", "Akoka", "Surulere"], 1.8, 0],
    [["moi moi", "moin moin"], ["Akoka", "Yaba"], 1.4, 0],
    [["fried rice"], ["Akoka", "Yaba", "Surulere"], 0.9, 0],
    [["eggs", "crate of eggs"], ["Ikeja", "Agege"], 1.2, 0],
    [["ugwu", "ugu"], ["Akoka", "Surulere"], 0.5, 0],
  ];
  for (let d = 13; d >= 0; d--) {
    const growth = 0.75 + (13 - d) * 0.035; // the pilot is growing
    for (const [texts, zones, perDay, found] of searches) {
      const k = Math.round(perDay * growth * (0.6 + rand() * 0.8));
      for (let i = 0; i < k; i++) {
        const c = canonical(pick(texts))!;
        out.push({ id: `sig-seed-${n}`, kind: "search", term: c.term, category: c.category, results: found ? found + Math.floor(rand() * 2) : 0, ...where(pick(zones)), actor: `seed:${Math.floor(rand() * 220)}`, at: at(d) });
        n++;
      }
    }
    // Deals opened. Bread and sardine rolls get looked at a lot; sardine rolls convert poorly.
    const viewed: [string, number][] = [["b-bread-yaba", 3], ["b-rolls-yaba", 2.6], ["b-tomato-bisi", 2], ["b-jollof", 2.2], ["b-tatashe", 1], ["b-banana", 0.8], ["b-yoghurt", 0.6]];
    for (const [id, perDay] of viewed) {
      const b = batches.find((x) => x.id === id);
      if (!b) continue;
      const sup = SUPPLIERS.find((x) => x.id === b.supplierId)!;
      const k = Math.round(perDay * growth * (0.6 + rand() * 0.8));
      for (let i = 0; i < k; i++) {
        const c = canonical(b.item)!;
        const zone = pick(Object.keys(ZONES).filter((z2) => z2 !== "Ikorodu" && (z2 === sup.zone || rand() < 0.35)));
        out.push({ id: `sig-seed-${n}`, kind: "view", term: c.term, category: b.category, batchId: b.id, supplierId: b.supplierId, ...where(zone), actor: `seed:${Math.floor(rand() * 220)}`, at: at(d) });
        n++;
      }
    }
  }
  return out.filter((x) => x.at < now).sort((a, b) => a.at - b.at);
}

/**
 * Demo accounts (test data, not real people or numbers). In demo mode they log in with one tap;
 * otherwise they use the normal phone-code flow like everyone else.
 */
export const DEMO_USERS: Omit<User, "createdAt">[] = [
  { id: "u-mama-bisi", phone: "+2348000000001", name: "Mama Bisi", role: "seller", supplierId: "sup-mama-bisi", demo: true },
  { id: "u-tunde", phone: "+2348000000002", name: "Tunde", role: "seller", supplierId: "sup-tunde-yaba", demo: true },
  { id: "u-iya-basira", phone: "+2348000000003", name: "Iya Basira", role: "seller", supplierId: "sup-iya-basira", demo: true },
  { id: "u-ngozi", phone: "+2348000000004", name: "Ngozi", role: "seller", supplierId: "sup-freshmart", demo: true },
  { id: "u-musa", phone: "+2348000000005", name: "Alhaji Musa", role: "seller", supplierId: "sup-alhaji-musa", demo: true },
  { id: "u-tunde-surulere", phone: "+2348000000006", name: "Tunde (Surulere branch)", role: "seller", supplierId: "sup-tunde-surulere", demo: true },
  { id: "u-aisha", phone: "+2348000000011", name: "Aisha", role: "buyer", buyerId: "buy-aisha", demo: true },
  { id: "u-emeka", phone: "+2348000000021", name: "Emeka", role: "farm", buyerId: "buy-emeka", demo: true },
  { id: "u-adunni", phone: "+2348000000022", name: "Adunni", role: "farm", buyerId: "buy-adunni", demo: true },
  { id: "u-greenlarva", phone: "+2348000000023", name: "GreenLarva team", role: "farm", buyerId: "buy-bsf", demo: true },
  { id: "u-admin", phone: "+2348000000099", name: "ReStocka team", role: "admin", demo: true },
];
