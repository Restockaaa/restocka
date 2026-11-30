import { CATEGORIES, MEAL_KG, co2AvoidedPerKg } from "./catalog";
import { ymd } from "./seed";
import type { BatchEvent, ProductionRecord } from "./types";

const D = 86400_000;
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DIVERTED = new Set(["collected", "fed_to_animals", "donated", "composted"]);

export interface Kpi {
  key: string;
  label: string;
  value: number;
  display: string;
  exact?: string;
  formula: string;
  window: string;
  hint?: string;
}

/** Eaten by people (sold or donated) vs recovered another way (animal feed, compost). */
const TO_PEOPLE = new Set(["collected", "donated"]);
const RECOVERED = new Set(["fed_to_animals", "composted"]);

export interface RecoveryBreakdown {
  people: { kg: number; pct: number };
  recovered: { kg: number; pct: number };
  binned: { kg: number; pct: number };
  routes: { key: string; label: string; kg: number; confirmedKg: number; reportedKg: number; ngn: number }[];
}

export function computeKpis(
  events: BatchEvent[],
  now: number,
  days = 28,
): { kpis: Kpi[]; weekly: WeeklyRow[]; outcomes: { name: string; kg: number }[]; categories: { name: string; kg: number; emoji: string }[]; recovery: RecoveryBreakdown } {
  const from = now - days * D;
  const ev = events.filter((e) => e.at >= from && e.at <= now);
  const sum = (f: (e: BatchEvent) => boolean, k: "kg" | "valueNgn" | "qty") => ev.filter(f).reduce((s, e) => s + e[k], 0);

  const kgDiverted = sum((e) => DIVERTED.has(e.type), "kg");
  const kgPeople = sum((e) => TO_PEOPLE.has(e.type), "kg");
  const kgRecovered = sum((e) => RECOVERED.has(e.type), "kg");
  const ngnPeople = sum((e) => e.type === "collected", "valueNgn");
  const ngnFarms = sum((e) => e.type === "fed_to_animals", "valueNgn");
  const ngn = ngnPeople + ngnFarms;
  const listedQty = sum((e) => e.type === "listed", "qty");
  const soldQty = sum((e) => e.type === "collected" || e.type === "fed_to_animals", "qty");
  const binnedKg = sum((e) => e.type === "binned", "kg");
  const co2 = ev.filter((e) => DIVERTED.has(e.type)).reduce((s, e) => s + e.kg * co2AvoidedPerKg(e.category, e.type), 0);
  const noShows = ev.filter((e) => e.type === "no_show").length;
  const reservations = ev.filter((e) => e.type === "reserved").length;

  const win = `last ${days} days, batch_events`;
  const kpis: Kpi[] = [
    { key: "kg", label: "Food saved from the bin", value: kgDiverted, display: `${fmt(kgDiverted)} kg`, formula: "Σ kg where event ∈ {collected, donated, fed_to_animals, composted}", window: win, hint: `${fmt(kgPeople)} kg eaten by people · ${fmt(kgRecovered)} kg to feed & compost` },
    { key: "ngn", label: "Money recovered", value: ngn, display: compactNgn(ngn), exact: "₦" + fmt(ngn), formula: "Σ value_ngn where event ∈ {collected, fed_to_animals}", window: win, hint: `${compactNgn(ngnPeople)} from food sold · ${compactNgn(ngnFarms)} from farms` },
    { key: "sell", label: "Sell-through", value: listedQty ? soldQty / listedQty : 0, display: pct(listedQty ? soldQty / listedQty : 0), formula: "qty sold (to people + to farms) ÷ qty listed", window: win, hint: "Pilot target ≥ 70%" },
    { key: "co2", label: "CO₂e avoided", value: co2, display: `${fmt(co2 / 1000, 1)} t`, formula: "Σ kg diverted × factor for its route: dumpsite emissions avoided (EPA WARM) + ½ production footprint if eaten by people (Poore & Nemecek 2018) + compost benefit", window: win },
    { key: "people", label: "Eaten by people", value: kgPeople, display: `${fmt(kgPeople)} kg`, formula: "Σ kg where event ∈ {collected, donated}", window: win, hint: "Food sold or donated for people to eat" },
    { key: "recovered", label: "Recovered as feed or compost", value: kgRecovered, display: `${fmt(kgRecovered)} kg`, formula: "Σ kg where event ∈ {fed_to_animals, composted}", window: win, hint: "Counted separately from food sold" },
    { key: "meals", label: "Meals equivalent", value: kgPeople / MEAL_KG, display: fmt(kgPeople / MEAL_KG), formula: "kg eaten by people ÷ 0.42 kg per meal", window: win },
    { key: "binned", label: "Still binned", value: binnedKg, display: `${fmt(binnedKg)} kg`, formula: "Σ kg where event = binned", window: win, hint: "Landfill. The number we drive to zero." },
    { key: "noshow", label: "No-show rate", value: reservations ? noShows / reservations : 0, display: pct(reservations ? noShows / reservations : 0), formula: "no_show events ÷ reserved events", window: win, hint: "Pilot target < 5%" },
  ];

  // Weekly stacked series (oldest first)
  const weeks = Math.ceil(days / 7);
  const weekly: WeeklyRow[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const a = now - (w + 1) * 7 * D;
    const b = now - w * 7 * D;
    const wk = ev.filter((e) => e.at >= a && e.at < b);
    const k = (types: string[]) => Math.round(wk.filter((e) => types.includes(e.type)).reduce((s, e) => s + e.kg, 0));
    weekly.push({ week: w === 0 ? "This wk" : `${w}w ago`, tier1: k(["collected", "donated"]), tier2: k(["fed_to_animals", "composted"]), binned: k(["binned"]) });
  }

  const outcomes = ["collected", "donated", "fed_to_animals", "composted", "binned"].map((t) => ({
    name: t === "collected" ? "sold to people" : t.replace(/_/g, " "),
    kg: Math.round(ev.filter((e) => e.type === t).reduce((s, e) => s + e.kg, 0)),
  }));

  const catMap = new Map<string, number>();
  for (const e of ev) if (DIVERTED.has(e.type)) catMap.set(e.category, (catMap.get(e.category) ?? 0) + e.kg);
  const categories = [...catMap.entries()]
    .map(([k, kg]) => ({ name: CATEGORIES[k as keyof typeof CATEGORIES].label, emoji: CATEGORIES[k as keyof typeof CATEGORIES].emoji, kg: Math.round(kg) }))
    .sort((a, b) => b.kg - a.kg);

  // Final outcome of food that wasn't sold to people at full or marked-down price.
  // "Confirmed" = the receiving farm or processor verified the pickup; "reported" = the seller logged it.
  const total = kgPeople + kgRecovered + binnedKg || 1;
  const route = (key: string, label: string) => {
    const rows = ev.filter((e) => e.type === key);
    const confirmedKg = rows.filter((e) => e.actor).reduce((s, e) => s + e.kg, 0);
    const kg = rows.reduce((s, e) => s + e.kg, 0);
    return { key, label, kg: Math.round(kg), confirmedKg: Math.round(confirmedKg), reportedKg: Math.round(kg - confirmedKg), ngn: Math.round(rows.reduce((s, e) => s + e.valueNgn, 0)) };
  };
  const recovery: RecoveryBreakdown = {
    people: { kg: Math.round(kgPeople), pct: kgPeople / total },
    recovered: { kg: Math.round(kgRecovered), pct: kgRecovered / total },
    binned: { kg: Math.round(binnedKg), pct: binnedKg / total },
    routes: [route("fed_to_animals", "Animal feed"), route("composted", "Compost"), route("donated", "Donated to people")],
  };

  return { kpis, weekly, outcomes, categories, recovery };
}

export interface WeeklyRow {
  week: string;
  tier1: number;
  tier2: number;
  binned: number;
}

// ---------------------------------------------------------------- forecasting (PRD FR-305)

export interface ForecastPoint {
  date: string;
  label: string;
  actual?: number;
  predicted: number;
  future?: boolean;
}

export interface SkuForecast {
  supplierId: string;
  sku: string;
  series: ForecastPoint[];
  mape: number;
  next7Total: number;
  dow: { day: string; surplus: number; produced: number }[];
  insight: { day: string; cutPct: number; cutUnits: number; savingsMonthly: number; text: string } | null;
  surplusRate: number;
}

/**
 * Seasonal-naive baseline: same weekday mean over the previous 6 weeks × recent-trend ratio.
 * Accuracy on seeded data is illustrative; the pilot reports per-SKU MAPE on real data.
 */
function predictFor(hist: ProductionRecord[], target: Date): number {
  const t = target.getTime();
  const before = hist.filter((h) => new Date(h.date + "T00:00:00").getTime() < t);
  const sameDow = before.filter((h) => new Date(h.date + "T00:00:00").getDay() === target.getDay()).slice(-6);
  if (!sameDow.length) return 0;
  const base = sameDow.reduce((s, h) => s + h.surplus, 0) / sameDow.length;
  const last14 = before.slice(-14);
  const prior = before.slice(-42, -14);
  const m = (a: ProductionRecord[]) => (a.length ? a.reduce((s, h) => s + h.surplus, 0) / a.length : 0);
  const trend = prior.length && m(prior) > 0 ? Math.max(0.8, Math.min(1.2, m(last14) / m(prior))) : 1;
  return Math.round(base * trend);
}

export function forecastSku(production: ProductionRecord[], supplierId: string, sku: string, now: number): SkuForecast {
  const hist = production.filter((p) => p.supplierId === supplierId && p.sku === sku).sort((a, b) => a.date.localeCompare(b.date));
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const series: ForecastPoint[] = [];
  let errSum = 0;
  let errN = 0;
  // Backtest: the last 21 recorded days, each predicted only from data before it.
  for (const h of hist.slice(-21)) {
    const d = new Date(h.date + "T00:00:00");
    const p = predictFor(hist, d);
    if (h.surplus > 0) {
      errSum += Math.abs(p - h.surplus) / h.surplus;
      errN++;
    }
    series.push({ date: h.date, label: label(d), actual: h.surplus, predicted: p });
  }
  let next7Total = 0;
  const extended = [...hist];
  for (let i = 0; i < 7; i++) {
    const d = new Date(today.getTime() + i * D);
    const p = predictFor(extended, d);
    next7Total += p;
    series.push({ date: ymd(d.getTime()), label: label(d), predicted: p, future: true });
    extended.push({ ...hist[hist.length - 1], date: ymd(d.getTime()), surplus: p });
  }

  const recent = hist.slice(-42);
  const dow = DOW.map((day, i) => {
    const rows = recent.filter((h) => new Date(h.date + "T00:00:00").getDay() === i);
    return {
      day,
      surplus: rows.length ? Math.round(rows.reduce((s, r) => s + r.surplus, 0) / rows.length) : 0,
      produced: rows.length ? Math.round(rows.reduce((s, r) => s + r.produced, 0) / rows.length) : 0,
    };
  });
  const order = [1, 2, 3, 4, 5, 6, 0];
  const worst = [...dow].sort((a, b) => b.surplus / (b.produced || 1) - a.surplus / (a.produced || 1))[0];
  const others = dow.filter((d) => d.day !== worst.day && d.produced);
  const typical = others.reduce((s, d) => s + d.surplus, 0) / (others.length || 1);
  const cutUnits = Math.max(0, Math.round(worst.surplus - typical));
  const cutPct = worst.produced ? Math.round((cutUnits / worst.produced) * 100) : 0;
  const unitCost = hist[hist.length - 1]?.unitCost ?? 0;
  const savingsMonthly = Math.round(cutUnits * unitCost * 4.33);
  const fullDay = { Sun: "Sundays", Mon: "Mondays", Tue: "Tuesdays", Wed: "Wednesdays", Thu: "Thursdays", Fri: "Fridays", Sat: "Saturdays" }[worst.day];
  const insight =
    cutUnits >= 3 && cutPct >= 2
      ? {
          day: worst.day,
          cutPct,
          cutUnits,
          savingsMonthly,
          text: `Make ${cutPct}% less ${sku.toLowerCase()} on ${fullDay}. You average ${worst.surplus} unsold vs ${Math.round(typical)} on other days. Cutting ${cutUnits} saves about ₦${savingsMonthly.toLocaleString("en-NG")}/month in ingredients.`,
        }
      : null;
  const produced = recent.reduce((s, r) => s + r.produced, 0);
  const surplus = recent.reduce((s, r) => s + r.surplus, 0);

  return {
    supplierId,
    sku,
    series,
    mape: errN ? errSum / errN : 0,
    next7Total,
    dow: order.map((i) => dow[i]),
    insight,
    surplusRate: produced ? surplus / produced : 0,
  };
}

const label = (d: Date) => `${DOW[d.getDay()]} ${d.getDate()}`;
function fmt(n: number, dp = 0) {
  return n.toLocaleString("en-NG", { maximumFractionDigits: dp, minimumFractionDigits: dp });
}
function compactNgn(n: number) {
  if (n >= 1_000_000) return "₦" + (n / 1_000_000).toFixed(2) + "M";
  if (n >= 100_000) return "₦" + Math.round(n / 1000) + "k";
  return "₦" + fmt(n);
}
function pct(n: number) {
  return `${Math.round(n * 100)}%`;
}
