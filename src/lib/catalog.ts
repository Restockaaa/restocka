import type { CategoryKey, RecoveryRoute, Storage } from "./types";

export interface CategoryRule {
  key: CategoryKey;
  label: string;
  emoji: string;
  /** Typical shelf life in hours once listed as surplus. Drives the markdown curve. */
  shelfLifeHours: number;
  /** Markdown curve exponent: <1 drops early (bread), >1 holds price then drops (frozen). */
  curve: number;
  maxDiscount: number;
  /** Hours before deadline when unsold stock moves to Tier 2. 0 = never (not fit for feed/compost routing). */
  tier2Hours: number;
  tier2PricePerKg: number;
  requiresCold: boolean;
  useBy: boolean;
  isMeat: boolean;
  requiresCookedAt: boolean;
  maxHoursAfterCooking?: number;
  /**
   * kg CO2e to produce 1 kg (global mean, farm to retail). Poore & Nemecek (2018), Science 360:987-992,
   * via Our World in Data "GHG emissions per kg of food product". Proxies: bread/pastry/packaged = wheat & rye,
   * vegetables = other vegetables, fruit = bananas, prepared meals = rice, dairy = milk, meat = poultry, fish = farmed fish.
   */
  productionCo2ePerKg: number;
  /** Net kg CO2e from landfilling 1 kg. US EPA WARM v16 (Dec 2023), Food Waste chapter Exhibit 1-46 (MTCO2e/short ton ÷ 907.185). */
  landfillCo2ePerKg: number;
  photoRequired: boolean;
}

export const CATEGORIES: Record<CategoryKey, CategoryRule> = {
  bread: { key: "bread", label: "Bread", emoji: "🍞", shelfLifeHours: 24, curve: 0.8, maxDiscount: 0.6, tier2Hours: 1.5, tier2PricePerKg: 250, requiresCold: false, useBy: false, isMeat: false, requiresCookedAt: false, productionCo2ePerKg: 1.57, landfillCo2ePerKg: 1.091, photoRequired: false },
  pastry: { key: "pastry", label: "Pastries & snacks", emoji: "🥐", shelfLifeHours: 18, curve: 0.9, maxDiscount: 0.6, tier2Hours: 1.5, tier2PricePerKg: 200, requiresCold: false, useBy: false, isMeat: false, requiresCookedAt: false, productionCo2ePerKg: 1.57, landfillCo2ePerKg: 1.091, photoRequired: false },
  tomato: { key: "tomato", label: "Tomatoes", emoji: "🍅", shelfLifeHours: 36, curve: 1.0, maxDiscount: 0.65, tier2Hours: 2, tier2PricePerKg: 120, requiresCold: false, useBy: false, isMeat: false, requiresCookedAt: false, productionCo2ePerKg: 2.09, landfillCo2ePerKg: 0.254, photoRequired: true },
  vegetables: { key: "vegetables", label: "Vegetables & peppers", emoji: "🫑", shelfLifeHours: 36, curve: 1.0, maxDiscount: 0.6, tier2Hours: 2, tier2PricePerKg: 100, requiresCold: false, useBy: false, isMeat: false, requiresCookedAt: false, productionCo2ePerKg: 0.53, landfillCo2ePerKg: 0.254, photoRequired: true },
  fruit: { key: "fruit", label: "Fruit", emoji: "🍌", shelfLifeHours: 48, curve: 1.1, maxDiscount: 0.55, tier2Hours: 2, tier2PricePerKg: 100, requiresCold: false, useBy: false, isMeat: false, requiresCookedAt: false, productionCo2ePerKg: 0.86, landfillCo2ePerKg: 0.254, photoRequired: true },
  prepared_meal: { key: "prepared_meal", label: "Prepared meals", emoji: "🍛", shelfLifeHours: 6, curve: 0.7, maxDiscount: 0.55, tier2Hours: 0.75, tier2PricePerKg: 80, requiresCold: false, useBy: true, isMeat: false, requiresCookedAt: true, maxHoursAfterCooking: 8, productionCo2ePerKg: 4.45, landfillCo2ePerKg: 0.551, photoRequired: true },
  dairy: { key: "dairy", label: "Dairy", emoji: "🥛", shelfLifeHours: 48, curve: 1.4, maxDiscount: 0.5, tier2Hours: 0, tier2PricePerKg: 0, requiresCold: true, useBy: true, isMeat: false, requiresCookedAt: false, productionCo2ePerKg: 3.15, landfillCo2ePerKg: 0.529, photoRequired: false },
  meat: { key: "meat", label: "Meat & poultry", emoji: "🍗", shelfLifeHours: 72, curve: 1.6, maxDiscount: 0.45, tier2Hours: 0, tier2PricePerKg: 0, requiresCold: true, useBy: true, isMeat: true, requiresCookedAt: false, productionCo2ePerKg: 9.87, landfillCo2ePerKg: 0.54, photoRequired: false },
  fish: { key: "fish", label: "Fish", emoji: "🐟", shelfLifeHours: 48, curve: 1.5, maxDiscount: 0.45, tier2Hours: 0, tier2PricePerKg: 0, requiresCold: true, useBy: true, isMeat: true, requiresCookedAt: false, productionCo2ePerKg: 13.63, landfillCo2ePerKg: 0.507, photoRequired: false },
  packaged: { key: "packaged", label: "Packaged goods", emoji: "📦", shelfLifeHours: 168, curve: 1.8, maxDiscount: 0.4, tier2Hours: 0, tier2PricePerKg: 0, requiresCold: false, useBy: false, isMeat: false, requiresCookedAt: false, productionCo2ePerKg: 1.57, landfillCo2ePerKg: 0.551, photoRequired: false },
};

export const CATEGORY_LIST = Object.values(CATEGORIES);

/** Simple demand multiplier per zone: busy zones discount less. */
export const ZONES: Record<string, { lat: number; lng: number; demand: number }> = {
  Yaba: { lat: 6.5095, lng: 3.3711, demand: 1.1 },
  "Mile 12": { lat: 6.6018, lng: 3.3958, demand: 0.95 },
  Surulere: { lat: 6.4969, lng: 3.3481, demand: 1.0 },
  Ikeja: { lat: 6.6018, lng: 3.3515, demand: 1.05 },
  Ikorodu: { lat: 6.6194, lng: 3.5105, demand: 0.85 },
  Agege: { lat: 6.6156, lng: 3.3209, demand: 0.9 },
  Akoka: { lat: 6.5158, lng: 3.3896, demand: 1.1 },
};

/** Validate a draft listing against PRD §7 category rules. Returns blocking errors and warnings. */
export function checkSafety(d: {
  category: CategoryKey;
  storage: Storage;
  containsMeat: boolean;
  cookedAt?: number;
  deadline: number;
  hasPhoto: boolean;
  now: number;
}): { errors: string[]; warnings: string[] } {
  const r = CATEGORIES[d.category];
  const errors: string[] = [];
  const warnings: string[] = [];
  if (r.requiresCold && d.storage === "ambient")
    errors.push(`${r.label} must be chilled or frozen to list.`);
  if (r.requiresCookedAt && !d.cookedAt) errors.push(`Prepared meals need a "cooked at" time.`);
  if (r.requiresCookedAt && d.cookedAt && r.maxHoursAfterCooking) {
    const latest = d.cookedAt + r.maxHoursAfterCooking * 3600_000;
    if (d.deadline > latest)
      errors.push(`Prepared meals can only be listed up to ${r.maxHoursAfterCooking}h after cooking.`);
  }
  if (d.deadline <= d.now) errors.push("Collection deadline must be in the future.");
  if (r.useBy && d.deadline > d.now + r.shelfLifeHours * 3600_000)
    warnings.push(`"Use by" items: deadline should not pass the printed date.`);
  if (r.photoRequired && !d.hasPhoto) warnings.push(`A photo is required for ${r.label.toLowerCase()} in the pilot.`);
  if (d.containsMeat) warnings.push("Contains meat: this batch will never be offered to pig farms (African swine fever risk).");
  return { errors, warnings };
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export const PLATFORM_FEE = { tier1: 0.08, tier2: 0.05 };
export const HOLD_MINUTES = 15;
export const MEAL_KG = 0.42; // WRAP convention: one meal ≈ 420 g of food

export const naira = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");

/** Alternative recovery routes the seller can choose for food people don't buy in time. */
export const ROUTE_LABEL: Record<RecoveryRoute, string> = {
  any: "Farms or compost",
  feed: "Animal feed only",
  compost: "Compost only",
  none: "You handle leftovers",
};

export const ROUTE_HINT: Record<RecoveryRoute, string> = {
  any: "Offered to the nearest pig, poultry or fish farm, or a compost / insect-protein processor.",
  feed: "Only farms that feed animals. Meat is never offered to pig farms (African swine fever).",
  compost: "Only compost and insect-protein (black soldier fly) processors.",
  none: "Stays on sale to people until closing. You log what happened afterwards.",
};

/** Share of the production footprint credited when people eat rescued food (it replaces food they'd have bought). 0 = low, 1 = high. */
export const PEOPLE_DISPLACEMENT = 0.5;
/** Net benefit of composting food waste: EPA WARM v16 Exhibit 1-43 (−0.15 MTCO2e/short ton). */
export const COMPOST_BENEFIT_PER_KG = 0.165;

/**
 * kg CO2e avoided per kg when a leftover takes this route instead of the dumpsite. Same method as
 * docs/impact-assessment.md: dumpsite emissions avoided, plus half the production footprint for food
 * people eat, plus the composting benefit. Feed displacement isn't credited (conservative).
 */
export function co2AvoidedPerKg(category: CategoryKey, eventType: string): number {
  const c = CATEGORIES[category];
  if (eventType === "collected" || eventType === "donated") return c.landfillCo2ePerKg + PEOPLE_DISPLACEMENT * c.productionCo2ePerKg;
  if (eventType === "fed_to_animals") return c.landfillCo2ePerKg;
  if (eventType === "composted") return c.landfillCo2ePerKg + COMPOST_BENEFIT_PER_KG;
  return 0;
}
