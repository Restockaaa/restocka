import { CATEGORIES, HOLD_MINUTES, PLATFORM_FEE, checkSafety, haversineKm } from "./catalog";
import { computeStatus, markdown, toView } from "./pricing";
import { canonical, pruneSignals } from "./demand";
import { buildSeed } from "./seed";
import type { Batch, BatchEvent, Buyer, CategoryKey, Condition, DbState, DemandSignal, EventType, RecoveryRoute, Reservation, SpoilageOutcome, StandingOrder, Storage } from "./types";

/**
 * In-memory demo store. Mirrors the Supabase v2 schema in supabase/schema.sql so it can be
 * swapped for real tables later. Kept on globalThis so dev hot-reloads keep the state.
 */
const g = globalThis as unknown as { __restocka?: DbState };

export function db(): DbState {
  if (!g.__restocka) g.__restocka = buildSeed();
  return g.__restocka;
}

export const now = () => Date.now() + db().offsetMs;

function log(text: string, kind: DbState["log"][number]["kind"] = "info") {
  const s = db();
  s.log.unshift({ at: now(), text, kind });
  s.log = s.log.slice(0, 60);
}

function emit(b: Batch, type: EventType, qty: number, valueNgn = 0, tier: 1 | 2 = 1, actor?: string) {
  const s = db();
  const e: BatchEvent = {
    id: s.nextEventId++,
    batchId: b.id,
    supplierId: b.supplierId,
    category: b.category,
    type,
    qty,
    kg: +(qty * b.unitKg).toFixed(2),
    valueNgn: Math.round(valueNgn),
    tier,
    actor,
    at: now(),
  };
  s.events.push(e);
}

const code6 = () => String(Math.floor(100000 + Math.random() * 900000));
const rid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 9)}`;

export const FEED_KINDS: Buyer["kind"][] = ["pig_farm", "poultry_farm", "fish_farm"];
export const RECOVERY_ROUTES: RecoveryRoute[] = ["any", "feed", "compost", "none"];

/** Does this receiver fit the seller's chosen recovery route? */
export function routeAllows(route: RecoveryRoute | undefined, kind: Buyer["kind"]) {
  const r = route ?? "any";
  if (r === "none") return false;
  if (r === "feed") return FEED_KINDS.includes(kind);
  if (r === "compost") return kind === "compost";
  return FEED_KINDS.includes(kind) || kind === "compost";
}

/** Buyers whose standing order can take this batch at Tier 2 (PRD FR-202a, §7 swill rule), within the seller's recovery route. */
export function tier2Matches(b: Batch) {
  const s = db();
  const sup = s.suppliers.find((x) => x.id === b.supplierId)!;
  const t = now();
  return s.standingOrders
    .filter((o) => o.active && o.categories.includes(b.category))
    .filter((o) => routeAllows(b.recovery, s.buyers.find((x) => x.id === o.buyerId)?.kind ?? "household"))
    .map((o) => {
      const buyer = s.buyers.find((x) => x.id === o.buyerId)!;
      const km = haversineKm(sup, buyer);
      const usedKg = s.reservations
        .filter((r) => r.buyerId === buyer.id && r.tier === 2 && r.createdAt > t - 7 * 86400_000 && r.status !== "released")
        .reduce((acc, r) => {
          const bb = s.batches.find((x) => x.id === r.batchId);
          return acc + r.qty * (bb?.unitKg ?? 0);
        }, 0);
      let blocked: string | null = null;
      if (b.containsMeat && buyer.kind === "pig_farm") blocked = "Contains meat: blocked for pig farms (ASF)";
      else if (b.containsMeat && !o.acceptsMeat) blocked = "Buyer does not accept meat";
      else if (km > o.maxDistanceKm) blocked = `Outside ${o.maxDistanceKm} km radius`;
      else if (usedKg >= o.maxKgPerWeek) blocked = "Weekly kg cap reached";
      return { order: o, buyer, km: +km.toFixed(1), usedKg: Math.round(usedKg), blocked };
    })
    .sort((a, b2) => a.km - b2.km);
}

/** Scheduled jobs (pg_cron every 5 min in production). Run on every read/write in the demo. */
export function sweep() {
  const s = db();
  const t = now();
  for (const r of s.reservations) {
    if (r.status === "pending_payment" && t > r.holdExpiresAt) {
      r.status = "released";
      const b = s.batches.find((x) => x.id === r.batchId);
      if (b) {
        if (!b.terminal) b.qtyRemaining += r.qty;
        emit(b, "reservation_expired", r.qty, 0, r.tier);
      }
      log(`Unpaid hold released after ${HOLD_MINUTES} min (${r.qty} × ${b?.item}).`, "payment");
    }
  }
  for (const b of s.batches) {
    if (b.terminal) continue;
    const status = computeStatus(b, t);
    if (status === "expired") {
      let leftover = b.qtyRemaining;
      for (const r of s.reservations.filter((x) => x.batchId === b.id && x.status === "paid")) {
        r.status = "no_show";
        leftover += r.qty;
        const buyer = s.buyers.find((x) => x.id === r.buyerId);
        if (buyer) buyer.noShows++;
        emit(b, "no_show", r.qty, 0, r.tier, r.buyerId);
        log(`No-show on ${b.item}: buyer refunded minus no-show fee (₦${Math.round(r.amount * 0.1)} to supplier).`, "payment");
      }
      b.terminal = "expired";
      b.qtyRemaining = leftover;
      emit(b, "expired", leftover);
      if (leftover > 0) log(`${b.item} expired with ${leftover} ${b.unit} unsold. Supplier asked to log what happened.`, "alert");
      continue;
    }
    if (status === "tier2" && !b.tier2OfferedAt && b.qtyRemaining > 0) {
      b.tier2OfferedAt = t;
      emit(b, "tier2_offered", b.qtyRemaining, 0, 2);
      const m = tier2Matches(b);
      const ok = m.filter((x) => !x.blocked).map((x) => x.buyer.name);
      const blocked = m.filter((x) => x.blocked).map((x) => `${x.buyer.name} (${x.blocked})`);
      log(
        `Tier-2 cutoff: ${b.item} auto-offered to ${ok.length ? ok.join(", ") : "no eligible standing orders"}` +
          (blocked.length ? `. Skipped: ${blocked.join("; ")}` : ""),
        "tier2",
      );
    }
    const outstanding = s.reservations.some((r) => r.batchId === b.id && (r.status === "pending_payment" || r.status === "paid"));
    if (b.qtyRemaining <= 0 && !outstanding) b.terminal = "sold_out";
  }
}

// ---------------------------------------------------------------- actions

export interface BatchDraft {
  supplierId: string;
  item: string;
  category: CategoryKey;
  qty: number;
  unit: string;
  unitKg: number;
  originalPrice: number;
  deadline: number;
  storage: Storage;
  condition: Condition;
  containsMeat: boolean;
  cookedAt?: number;
  photo?: string;
  recovery?: RecoveryRoute;
  source: Batch["source"];
}

/** A rule was broken (e.g. sold out, wrong code). Changes made before it (like counting a wrong attempt) are kept. */
export class ActionError extends Error {
  keepChanges = true;
}

export function createBatch(d: BatchDraft) {
  const s = db();
  const t = now();
  const safety = checkSafety({ ...d, hasPhoto: !!d.photo, now: t });
  if (safety.errors.length) throw new ActionError(safety.errors.join(" "));
  if (!(d.qty > 0)) throw new ActionError("Quantity must be more than zero.");
  const recovery: RecoveryRoute = RECOVERY_ROUTES.includes(d.recovery as RecoveryRoute) ? (d.recovery as RecoveryRoute) : "any";
  if (d.condition === "tier2_only" && recovery === "none") throw new ActionError("Food that's only fit for animals or compost needs a recovery route. Choose farms or compost.");
  if (CATEGORIES[d.category].tier2Hours === 0 && recovery !== "any" && recovery !== "none")
    throw new ActionError(`${CATEGORIES[d.category].label} can't go to animal feed or compost through ReStocka.`);
  const b: Batch = {
    id: rid("b"),
    supplierId: d.supplierId,
    item: d.item,
    category: d.category,
    qty: d.qty,
    qtyRemaining: d.qty,
    unit: d.unit,
    unitKg: d.unitKg,
    originalPrice: d.originalPrice,
    listedAt: t,
    deadline: d.deadline,
    storage: d.storage,
    condition: d.condition,
    containsMeat: d.containsMeat || CATEGORIES[d.category].isMeat,
    cookedAt: d.cookedAt,
    photo: d.photo,
    emoji: CATEGORIES[d.category].emoji,
    terminal: null,
    recovery: recovery === "any" ? undefined : recovery,
    source: d.source,
  };
  s.batches.unshift(b);
  emit(b, "listed", b.qty);
  const sup = s.suppliers.find((x) => x.id === b.supplierId)!;
  const { price } = markdown(b, sup, t);
  log(`${sup.name} listed ${b.qty} ${b.unit} ${b.item} via ${d.source} at ₦${price.toLocaleString()} each.`, d.source === "web" ? "info" : "ai");
  sweep();
  return { batch: b, warnings: safety.warnings };
}

export function withdraw(batchId: string) {
  const b = mustBatch(batchId);
  b.terminal = "withdrawn";
  log(`${b.item} withdrawn by supplier.`);
}

function mustBatch(id: string) {
  const b = db().batches.find((x) => x.id === id);
  if (!b) throw new ActionError("Batch not found.");
  return b;
}

/** Atomic reservation: check-and-decrement in one step (a SELECT … FOR UPDATE in Postgres). */
export function reserve(batchId: string, buyerId: string, qty: number) {
  sweep();
  const s = db();
  const b = mustBatch(batchId);
  const t = now();
  const status = computeStatus(b, t);
  if (b.terminal || status === "expired") throw new ActionError("This batch is no longer available.");
  const buyer = s.buyers.find((x) => x.id === buyerId)!;
  const isTier2Buyer = buyer.kind !== "household" && buyer.kind !== "vendor" && buyer.kind !== "food_bank";
  const tier: 1 | 2 = isTier2Buyer ? 2 : 1;
  if (tier === 1 && status === "tier2") throw new ActionError("This batch has moved to Tier 2 (animal feed / compost).");
  if (tier === 2) {
    const m = tier2Matches(b).find((x) => x.buyer.id === buyerId);
    if (!m) throw new ActionError("No standing order covers this category.");
    if (m.blocked) throw new ActionError(m.blocked);
  }
  if (b.qtyRemaining <= 0) throw new ActionError("Sorry, this just sold out.");
  if (!(qty > 0) || qty > b.qtyRemaining) throw new ActionError(`Only ${b.qtyRemaining} ${b.unit}${b.qtyRemaining === 1 ? "" : "s"} left.`);
  b.qtyRemaining -= qty;
  const sup = s.suppliers.find((x) => x.id === b.supplierId)!;
  const unitPrice = tier === 2 ? Math.round(b.unitKg * CATEGORIES[b.category].tier2PricePerKg) : markdown(b, sup, t).price;
  const amount = unitPrice * qty;
  const r: Reservation = {
    id: rid("r"),
    batchId,
    buyerId,
    qty,
    unitPrice,
    amount,
    platformFee: Math.round(amount * (tier === 2 ? PLATFORM_FEE.tier2 : PLATFORM_FEE.tier1)),
    tier,
    // Tier-2 standing orders are invoiced weekly, so they skip pay-to-reserve.
    status: tier === 2 ? "paid" : "pending_payment",
    createdAt: t,
    holdExpiresAt: t + HOLD_MINUTES * 60_000,
    pickupCode: code6(),
    failedAttempts: 0,
    paidAt: tier === 2 ? t : undefined,
    paymentRef: tier === 2 ? `INV-${Date.now().toString(36).toUpperCase()}` : undefined,
  };
  s.reservations.unshift(r);
  emit(b, "reserved", qty, amount, tier, buyerId);
  log(
    tier === 2
      ? `${buyer.name} accepted ${qty} ${b.unit} (${(qty * b.unitKg).toFixed(0)} kg) of ${b.item} on standing order. Invoiced weekly.`
      : `${buyer.name} reserved ${qty} × ${b.item}. Holding ${HOLD_MINUTES} min for payment.`,
    tier === 2 ? "tier2" : "payment",
  );
  return r;
}

export function pay(reservationId: string, method: string) {
  sweep();
  const r = db().reservations.find((x) => x.id === reservationId);
  if (!r) throw new ActionError("Reservation not found.");
  if (r.status !== "pending_payment") throw new ActionError(r.status === "released" ? "Hold expired. Please reserve again." : "Already paid.");
  r.status = "paid";
  r.paidAt = now();
  r.paymentRef = `DEMO-${Math.random().toString(36).slice(2, 10)}`;
  log(`Payment received (${method}, simulated): ₦${r.amount.toLocaleString()}. Pickup code issued to buyer.`, "payment");
  return r;
}

export function cancelReservation(reservationId: string) {
  const r = db().reservations.find((x) => x.id === reservationId);
  if (!r || r.status !== "pending_payment") throw new ActionError("Only unpaid holds can be cancelled.");
  r.holdExpiresAt = 0;
  sweep();
}

export function verifyPickup(supplierId: string, code: string, qty?: number) {
  sweep();
  const s = db();
  const mine = s.reservations.filter((r) => {
    const b = s.batches.find((x) => x.id === r.batchId);
    return b?.supplierId === supplierId && r.status === "paid";
  });
  const r = mine.find((x) => x.pickupCode === code.trim());
  if (!r) {
    for (const x of mine) x.failedAttempts++;
    if (mine.some((x) => x.failedAttempts >= 5)) throw new ActionError("Too many wrong codes. Verification locked for this reservation; contact support.");
    throw new ActionError("Code not recognised.");
  }
  if (r.failedAttempts >= 5) throw new ActionError("Verification locked after 5 wrong attempts.");
  const b = mustBatch(r.batchId);
  const handed = qty && qty > 0 && qty < r.qty ? qty : r.qty;
  r.status = "collected";
  r.collectedAt = now();
  r.collectedQty = handed;
  const value = r.unitPrice * handed;
  emit(b, r.tier === 2 ? "fed_to_animals" : "collected", handed, value, r.tier, r.buyerId);
  if (handed < r.qty) {
    if (!b.terminal) b.qtyRemaining += r.qty - handed;
    log(`Partial pickup: ${handed}/${r.qty} handed over; ${r.qty - handed} released back to the market.`);
  }
  const buyer = s.buyers.find((x) => x.id === r.buyerId);
  log(`Pickup verified: ${handed} × ${b.item} collected by ${buyer?.name}.`);
  sweep();
  return { reservation: r, batch: b };
}

export function logSpoilage(batchId: string, outcome: SpoilageOutcome) {
  const b = mustBatch(batchId);
  if (b.terminal !== "expired") throw new ActionError("Only expired batches need a spoilage log.");
  if (b.spoilageLogged) throw new ActionError("Already logged.");
  b.spoilageLogged = outcome;
  const qty = b.qtyRemaining;
  b.qtyRemaining = 0;
  emit(b, outcome, qty, 0, outcome === "binned" ? 1 : 2);
  log(`Spoilage logged: ${qty} ${b.unit} ${b.item} → ${outcome.replace(/_/g, " ")}.`, outcome === "binned" ? "alert" : "info");
}

export function updateStandingOrder(id: string, patch: Partial<StandingOrder>) {
  const o = db().standingOrders.find((x) => x.id === id);
  if (!o) throw new ActionError("Standing order not found.");
  Object.assign(o, patch);
  log(`Standing order updated for ${db().buyers.find((b) => b.id === o.buyerId)?.name}.`, "tier2");
}

/**
 * Record a buyer-side demand signal (a search or a deal opened). Duplicates from the same person
 * within 30 minutes are ignored, and each person is capped at 60 signals an hour.
 */
export function trackSignal(input: { kind: DemandSignal["kind"]; text?: string; batchId?: string; results?: number; actor: string; zone: string; lat: number; lng: number }) {
  const s = db();
  const t = now();
  let term: string | undefined;
  let category: CategoryKey | undefined;
  let batchId: string | undefined;
  let supplierId: string | undefined;
  if (input.kind === "view") {
    const b = s.batches.find((x) => x.id === input.batchId);
    if (!b) return false;
    const c = canonical(b.item);
    term = c?.term ?? b.item;
    category = b.category;
    batchId = b.id;
    supplierId = b.supplierId;
  } else {
    const c = canonical(input.text ?? "");
    if (!c) return false;
    term = c.term;
    category = c.category;
  }
  const recent = s.signals.filter((x) => x.actor === input.actor && x.at > t - 3600_000);
  if (recent.length >= 60) return false;
  if (recent.some((x) => x.kind === input.kind && x.term === term && x.batchId === batchId && x.at > t - 30 * 60_000)) return false;
  s.signals.push({
    id: rid("sig"),
    kind: input.kind,
    term,
    category,
    batchId,
    supplierId,
    results: input.kind === "search" ? Math.max(0, Math.min(999, Math.round(input.results ?? 0))) : undefined,
    zone: input.zone,
    lat: input.lat,
    lng: input.lng,
    actor: input.actor,
    at: t,
  });
  pruneSignals(s, t);
  return true;
}

export function advance(hours: number) {
  db().offsetMs += hours * 3600_000;
  log(`⏩ Demo clock moved forward ${hours}h.`);
  sweep();
}

/** Reset demo data, but keep accounts people created and who is logged in. */
export function reset() {
  const old = g.__restocka;
  const fresh = buildSeed();
  if (old) {
    const seedUserIds = new Set(fresh.users.map((u) => u.id));
    const created = old.users.filter((u) => !seedUserIds.has(u.id));
    fresh.users.push(...created);
    fresh.sessions = old.sessions;
    for (const u of created) {
      const sup = old.suppliers.find((x) => x.id === u.supplierId);
      if (sup) fresh.suppliers.push(sup);
      const buyer = old.buyers.find((x) => x.id === u.buyerId);
      if (buyer) fresh.buyers.push({ ...buyer, noShows: 0 });
      fresh.standingOrders.push(...old.standingOrders.filter((o) => o.buyerId === u.buyerId));
    }
  }
  g.__restocka = fresh;
}

export function getBatch(id: string) {
  return db().batches.find((b) => b.id === id);
}
export function getReservation(id: string) {
  return db().reservations.find((r) => r.id === id);
}
export function getStandingOrder(id: string) {
  return db().standingOrders.find((o) => o.id === id);
}

// ---------------------------------------------------------------- read model

export function snapshot(viewer?: string) {
  sweep();
  const s = db();
  const t = now();
  const batches = s.batches.map((b) => toView(b, s.suppliers, s.reservations, t));
  const reservations = s.reservations.map((r) => ({
    ...r,
    // Pickup codes are only ever shown to the buyer who paid (PRD §9).
    pickupCode: viewer === r.buyerId && r.status !== "pending_payment" ? r.pickupCode : undefined,
    batch: batches.find((b) => b.id === r.batchId),
    buyer: s.buyers.find((b) => b.id === r.buyerId) as Buyer,
  }));
  const tier2 = batches
    .filter((b) => b.status === "tier2" && b.qtyRemaining > 0)
    .map((b) => ({ batchId: b.id, matches: tier2Matches(s.batches.find((x) => x.id === b.id)!) }));
  return {
    now: t,
    offsetMs: s.offsetMs,
    suppliers: s.suppliers,
    buyers: s.buyers,
    batches,
    reservations,
    standingOrders: s.standingOrders,
    tier2,
    log: s.log.slice(0, 25),
  };
}

export type Snapshot = ReturnType<typeof snapshot>;
