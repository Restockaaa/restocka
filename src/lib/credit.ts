import model from "./credit-model.json";
import { co2AvoidedPerKg } from "./catalog";
import { ymd } from "./seed";
import type { DbState, Supplier } from "./types";

/**
 * Credit readiness and green rating, computed from a seller's own ReStocka records.
 *
 * The scorecard (coefficients, scaling, bands) is trained in
 * data-science/notebooks/restocka_credit_readiness.ipynb and exported to credit-model.json.
 * It was trained on a SIMULATED loan book: it shows readiness, it is not a credit decision.
 */

const D = 86400_000;
const MIN_DAYS = 14;
const DIVERTED = new Set(["collected", "donated", "fed_to_animals", "composted"]);
const CONFIRMED_ROUTES = new Set(["collected", "fed_to_animals", "composted"]);

type FeatureKey = (typeof model.features)[number];

export interface Factor {
  key: string;
  label: string;
  value: string;
  effect: number; // log-odds contribution vs an average seller; + helps
  advice: string;
}

export interface WeekRow {
  label: string;
  from: string;
  salesNgn: number;
  wastePct: number | null;
  surplusSoldNgn: number;
  keptFromBinKg: number;
  confirmedKg: number;
}

export interface CreditReport {
  supplier: Pick<Supplier, "id" | "name" | "owner" | "type" | "zone" | "rating" | "verified">;
  ready: boolean;
  daysLogged: number;
  daysNeeded: number;
  asOf: number;
  score?: {
    repayChance: number; // 0-1
    band: "A" | "B" | "C" | "D";
    bandLabel: string;
    indicativeLimitNgn: number | null;
    helping: Factor[];
    holdingBack: Factor[];
  };
  green?: {
    grade: "A" | "B" | "C" | "D";
    score: number;
    wasteRatePct: number;
    typicalWastePct: number;
    divertedPct: number | null;
    co2eKg28d: number;
    greenLoanEligible: boolean;
  };
  summary?: {
    avgWeeklySalesNgn: number;
    salesSteadinessPct: number; // 100 - CV%
    weeksOfRecords: number;
    loggingPct: number;
    wasteTrendPts: number;
    surplusSoldNgn28d: number;
    keptFromBinKg28d: number;
    confirmedKg28d: number;
  };
  weeks: WeekRow[];
  modelNote: string;
}

const BAND_LABEL: Record<string, string> = {
  A: "Ready for a working-capital loan",
  B: "Ready, within a lender's usual limit",
  C: "Building: a few more steady weeks",
  D: "Not yet",
};

const TYPICAL_WASTE = model.typical_waste as Record<string, number>;
const clip = (k: string, v: number) => {
  const r = (model.clip as Record<string, number[]>)[k];
  return r ? Math.min(r[1], Math.max(r[0], v)) : v;
};
const pct = (v: number) => Math.round(v * 100);

export function creditReport(s: DbState, supplierId: string, now: number): CreditReport | null {
  const sup = s.suppliers.find((x) => x.id === supplierId);
  if (!sup) return null;
  const today0 = new Date(now);
  today0.setHours(0, 0, 0, 0);
  const t0 = today0.getTime();

  const prod = s.production.filter((p) => p.supplierId === supplierId);
  const dayMs = (d: string) => new Date(d + "T00:00:00").getTime();
  const inRange = (d: string, fromDaysAgo: number, toDaysAgo: number) => {
    const t = dayMs(d);
    return t >= t0 - fromDaysAgo * D && t < t0 - toDaysAgo * D;
  };
  const price = (p: (typeof prod)[number]) => p.unitPrice ?? p.unitCost * 1.6;
  const value = (rows: typeof prod, k: "produced" | "surplus" | "sold") =>
    rows.reduce((a, p) => a + (k === "sold" ? Math.max(0, p.produced - p.surplus) : p[k]) * price(p), 0);

  const dates = [...new Set(prod.map((p) => p.date))].sort();
  const last28 = prod.filter((p) => inRange(p.date, 28, 0));
  const prev28 = prod.filter((p) => inRange(p.date, 56, 28));
  const daysLogged = new Set(last28.map((p) => p.date)).size;

  const events = s.events.filter((e) => e.supplierId === supplierId);
  const weeks: WeekRow[] = [];
  for (let w = 7; w >= 0; w--) {
    const rows = prod.filter((p) => inRange(p.date, (w + 1) * 7, w * 7));
    const a = t0 - (w + 1) * 7 * D, b = t0 - w * 7 * D;
    const ev = events.filter((e) => e.at >= a && e.at < b);
    const produced = value(rows, "produced");
    weeks.push({
      label: w === 0 ? "Last 7 days" : `${w + 1} wks ago`,
      from: ymd(a),
      salesNgn: Math.round(value(rows, "sold")),
      wastePct: produced ? Math.round((value(rows, "surplus") / produced) * 1000) / 10 : null,
      surplusSoldNgn: Math.round(ev.filter((e) => e.type === "collected" || e.type === "fed_to_animals").reduce((x, e) => x + e.valueNgn, 0)),
      keptFromBinKg: Math.round(ev.filter((e) => DIVERTED.has(e.type)).reduce((x, e) => x + e.kg, 0)),
      confirmedKg: Math.round(ev.filter((e) => CONFIRMED_ROUTES.has(e.type) && (e.type === "collected" || e.actor)).reduce((x, e) => x + e.kg, 0)),
    });
  }

  const base: CreditReport = {
    supplier: { id: sup.id, name: sup.name, owner: sup.owner, type: sup.type, zone: sup.zone, rating: sup.rating, verified: sup.verified },
    ready: daysLogged >= MIN_DAYS,
    daysLogged,
    daysNeeded: MIN_DAYS,
    asOf: now,
    weeks,
    modelNote:
      "Readiness estimate from ReStocka records, using a scorecard trained on a simulated loan book until a lender pilot provides real repayment data. It is not a credit decision; lenders set terms.",
  };

  // ---- features (same definitions as the notebook) ----
  const fullWeeks = weeks.filter((w) => w.salesNgn > 0);
  const avgWeekly = fullWeeks.reduce((a, w) => a + w.salesNgn, 0) / (fullWeeks.length || 1);
  const sd = Math.sqrt(fullWeeks.reduce((a, w) => a + (w.salesNgn - avgWeekly) ** 2, 0) / Math.max(1, fullWeeks.length - 1));
  const cv = avgWeekly ? sd / avgWeekly : 0.3;
  const waste28 = value(last28, "produced") ? value(last28, "surplus") / value(last28, "produced") : 0;
  const wastePrev = value(prev28, "produced") ? value(prev28, "surplus") / value(prev28, "produced") : waste28;
  const trendPts = (waste28 - wastePrev) * 100;
  const typical = TYPICAL_WASTE[sup.type] ?? 0.1;
  const ev28 = events.filter((e) => e.at >= now - 28 * D && e.at <= now);
  const kept = ev28.filter((e) => DIVERTED.has(e.type)).reduce((a, e) => a + e.kg, 0);
  const binned = ev28.filter((e) => e.type === "binned").reduce((a, e) => a + e.kg, 0);
  const diverted = kept + binned > 0 ? kept / (kept + binned) : null;
  const co2 = ev28.filter((e) => DIVERTED.has(e.type)).reduce((a, e) => a + e.kg * co2AvoidedPerKg(e.category, e.type), 0);
  const weeksOfRecords = dates.length ? Math.max(1, (now - dayMs(dates[0])) / (7 * D)) : 0;

  const raw: Record<FeatureKey, number> = {
    log_weeks: Math.log(Math.max(1, weeksOfRecords)),
    logging_share: daysLogged / 28,
    buyer_rating: sup.rating,
    sales_cv: cv,
    waste_rel: waste28 / typical,
    waste_trend_pts: trendPts,
    diverted_share: diverted ?? model.mean.diverted_share,
    log_sales: Math.log(Math.max(1, avgWeekly)),
    type_market_trader: sup.type === "market_trader" ? 1 : 0,
    type_restaurant: sup.type === "restaurant" ? 1 : 0,
    type_supermarket: sup.type === "supermarket" ? 1 : 0,
  };

  // Green rating (transparent rule, see notebook §6)
  const gScore = model.green.weights.waste * (1 - Math.min(waste28 / typical, 2) / 2) + model.green.weights.diverted * (diverted ?? 0);
  const gGrade = gScore >= model.green.cuts.A ? "A" : gScore >= model.green.cuts.B ? "B" : gScore >= model.green.cuts.C ? "C" : "D";
  base.green = {
    grade: gGrade,
    score: gScore,
    wasteRatePct: Math.round(waste28 * 1000) / 10,
    typicalWastePct: Math.round(typical * 1000) / 10,
    divertedPct: diverted === null ? null : pct(diverted),
    co2eKg28d: Math.round(co2),
    greenLoanEligible: gGrade === "A" || gGrade === "B",
  };
  base.summary = {
    avgWeeklySalesNgn: Math.round(avgWeekly),
    salesSteadinessPct: Math.max(0, 100 - pct(cv)),
    weeksOfRecords: Math.round(weeksOfRecords),
    loggingPct: pct(daysLogged / 28),
    wasteTrendPts: Math.round(trendPts * 10) / 10,
    surplusSoldNgn28d: Math.round(ev28.filter((e) => e.type === "collected" || e.type === "fed_to_animals").reduce((a, e) => a + e.valueNgn, 0)),
    keptFromBinKg28d: Math.round(kept),
    confirmedKg28d: Math.round(ev28.filter((e) => e.type === "collected" || ((e.type === "fed_to_animals" || e.type === "composted") && e.actor)).reduce((a, e) => a + e.kg, 0)),
  };
  if (!base.ready) return base;

  // ---- scorecard ----
  let logit = model.intercept;
  const effects: Record<string, number> = {};
  for (const f of model.features as FeatureKey[]) {
    const x = clip(f, raw[f]);
    const z = (x - (model.mean as Record<string, number>)[f]) / (model.std as Record<string, number>)[f];
    const e = (model.coef as Record<string, number>)[f] * z;
    logit += e;
    effects[f] = e;
  }
  const repay = 1 / (1 + Math.exp(-logit));
  const late = 1 - repay;
  const band = (model.bands.find((b) => late <= b.max_late)?.band ?? "D") as "A" | "B" | "C" | "D";

  const factors: Factor[] = [
    { key: "sales_cv", label: "Steady sales", value: `${Math.max(0, 100 - pct(cv))}% steady week to week`, effect: effects.sales_cv, advice: "Sales that swing a lot from week to week worry lenders most. Steadier stock levels help." },
    { key: "logging_share", label: "Days logged", value: `${daysLogged} of the last 28 days`, effect: effects.logging_share, advice: "Log what's left every evening, even on quiet days." },
    { key: "waste_rel", label: "Waste vs your trade", value: `${base.green.wasteRatePct}% left over (typical ${base.green.typicalWastePct}%)`, effect: effects.waste_rel, advice: "Follow tomorrow's plan: wasted stock is money that can't repay a loan." },
    { key: "log_weeks", label: "Length of records", value: `${Math.round(weeksOfRecords)} weeks`, effect: effects.log_weeks, advice: "Every extra week of records makes the score more reliable." },
    { key: "waste_trend_pts", label: "Waste trend", value: `${trendPts <= 0 ? "down" : "up"} ${Math.abs(Math.round(trendPts * 10) / 10)} pts vs the month before`, effect: effects.waste_trend_pts, advice: trendPts > 0 ? "Waste rising month on month pulls the score down. Follow tomorrow's plan to bring it back." : "Falling, but more slowly than most sellers. Following tomorrow's plan cuts it faster." },
    { key: "buyer_rating", label: "Buyer rating", value: `★ ${sup.rating}`, effect: effects.buyer_rating, advice: "Honour every pickup on time to keep your rating up." },
    { key: "diverted_share", label: "Leftovers kept from the bin", value: diverted === null ? "no leftovers logged yet" : `${pct(diverted)}%`, effect: effects.diverted_share, advice: "Choose 'Farms or compost' so unsold food still earns." },
    { key: "log_sales", label: "Sales size", value: `₦${Math.round(avgWeekly).toLocaleString("en-NG")} a week`, effect: effects.log_sales, advice: "Size matters little: steady records count for more." },
  ];
  const helping = factors.filter((f) => f.effect > 0.05).sort((a, b) => b.effect - a.effect).slice(0, 3);
  const holdingBack = factors.filter((f) => f.effect < -0.05).sort((a, b) => a.effect - b.effect).slice(0, 3);

  base.score = {
    repayChance: repay,
    band,
    bandLabel: BAND_LABEL[band],
    indicativeLimitNgn: band === "A" || band === "B" ? Math.round((avgWeekly * model.loan_weeks_of_sales) / 10000) * 10000 : null,
    helping,
    holdingBack,
  };
  return base;
}
