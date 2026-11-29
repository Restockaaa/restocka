import { CATEGORIES, ZONES } from "./catalog";
import type { Batch, BatchStatus, BatchView, Reservation, Supplier } from "./types";

/**
 * Smart markdown (PRD FR-102a): price = f(hours left, category shelf-life curve, condition, zone demand).
 * Surplus is always at least 20% below full price.
 */
export function markdown(b: Batch, supplier: Supplier, now: number) {
  const r = CATEGORIES[b.category];
  const hoursLeft = (b.deadline - now) / 3600_000;
  const remainingFrac = Math.max(0, Math.min(1, hoursLeft / r.shelfLifeHours));
  const elapsed = 1 - remainingFrac;
  let discount = 0.2 + (r.maxDiscount - 0.2) * Math.pow(elapsed, r.curve);
  if (b.condition === "soft") discount += 0.12;
  const demand = ZONES[supplier.zone]?.demand ?? 1;
  discount = discount / demand;
  discount = Math.max(0.2, Math.min(r.maxDiscount + 0.12, discount));
  const price = Math.max(50, Math.round((b.originalPrice * (1 - discount)) / 50) * 50);
  return { price, discountPct: Math.round((1 - price / b.originalPrice) * 100), hoursLeft };
}

/**
 * Hours before the deadline when unsold stock moves to Tier 2. Capped at 40% of the listing
 * window so short listings still get a fair chance with people first.
 */
export function tier2CutoffHours(b: Pick<Batch, "category" | "deadline" | "listedAt">) {
  const r = CATEGORIES[b.category];
  const window = (b.deadline - b.listedAt) / 3600_000;
  return Math.min(r.tier2Hours, Math.max(0, window * 0.4));
}

export function computeStatus(b: Batch, now: number): BatchStatus {
  if (b.terminal) return b.terminal;
  const hoursLeft = (b.deadline - now) / 3600_000;
  if (hoursLeft <= 0) return "expired";
  const r = CATEGORIES[b.category];
  if (b.condition === "tier2_only" && r.tier2Hours > 0) return "tier2";
  // "none": the seller handles leftovers themselves, so it stays on sale to people until closing.
  if (r.tier2Hours > 0 && b.recovery !== "none" && hoursLeft <= tier2CutoffHours(b)) return "tier2";
  if (hoursLeft < 6) return "critical";
  if (hoursLeft < 12) return "closing";
  return "fresh";
}

export function toView(
  b: Batch,
  suppliers: Supplier[],
  reservations: Reservation[],
  now: number,
): BatchView {
  const supplier = suppliers.find((s) => s.id === b.supplierId)!;
  const { price, discountPct, hoursLeft } = markdown(b, supplier, now);
  const status = computeStatus(b, now);
  const reservedQty = reservations
    .filter((r) => r.batchId === b.id && (r.status === "pending_payment" || r.status === "paid"))
    .reduce((s, r) => s + r.qty, 0);
  return {
    ...b,
    supplier,
    status,
    hoursLeft,
    currentPrice: price,
    discountPct,
    tier: status === "tier2" ? 2 : 1,
    tier2PricePerKg: CATEGORIES[b.category].tier2PricePerKg,
    qtyKg: +(b.qty * b.unitKg).toFixed(1),
    reservedQty,
  };
}
