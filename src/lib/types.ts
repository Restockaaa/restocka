export type CategoryKey =
  | "bread"
  | "pastry"
  | "tomato"
  | "vegetables"
  | "fruit"
  | "prepared_meal"
  | "dairy"
  | "meat"
  | "fish"
  | "packaged";

export type Storage = "ambient" | "chilled" | "frozen";
export type Condition = "fresh" | "soft" | "tier2_only";
export type TerminalState = "sold_out" | "expired" | "withdrawn";

/** Status is computed from time, never stored (PRD §9). */
export type BatchStatus =
  | "fresh"
  | "closing"
  | "critical"
  | "tier2"
  | "expired"
  | "sold_out"
  | "withdrawn";

export type SupplierType = "bakery" | "market_trader" | "supermarket" | "restaurant";

export interface Supplier {
  id: string;
  name: string;
  owner: string;
  type: SupplierType;
  zone: string;
  lat: number;
  lng: number;
  verified: boolean;
  rating: number;
  channel: "whatsapp" | "web";
}

export interface Batch {
  id: string;
  supplierId: string;
  item: string;
  category: CategoryKey;
  qty: number;
  qtyRemaining: number;
  unit: string;
  unitKg: number;
  originalPrice: number; // ₦ per unit at full price
  listedAt: number;
  deadline: number; // collection deadline (end of pickup window)
  pickupStart?: number;
  storage: Storage;
  condition: Condition;
  containsMeat: boolean;
  cookedAt?: number;
  photo?: string; // data URL thumbnail
  emoji: string;
  terminal: TerminalState | null;
  tier2OfferedAt?: number;
  spoilageLogged?: SpoilageOutcome;
  /** What happens if people don't buy it in time. Absent = "any" (farms or compost, best match). */
  recovery?: RecoveryRoute;
  source: "web" | "whatsapp" | "photo";
}

/**
 * Alternative recovery pathway when food can't be sold to people:
 * any = animal-feed farms or compost, whichever matches; feed = animal-feed farms only;
 * compost = compost / insect-protein processors only; none = keep selling to people until closing, seller handles the rest.
 */
export type RecoveryRoute = "any" | "feed" | "compost" | "none";

export type SpoilageOutcome = "binned" | "donated" | "fed_to_animals" | "composted";

export type EventType =
  | "listed"
  | "price_changed"
  | "reserved"
  | "collected"
  | "reservation_expired"
  | "tier2_offered"
  | "expired"
  | "donated"
  | "binned"
  | "fed_to_animals"
  | "composted"
  | "no_show";

/** Append-only ledger. Every KPI is computed from here (PRD §12 measurement rule). */
export interface BatchEvent {
  id: number;
  batchId: string;
  supplierId: string;
  category: CategoryKey;
  type: EventType;
  qty: number;
  kg: number;
  valueNgn: number;
  tier: 1 | 2;
  actor?: string;
  at: number;
}

export type ReservationStatus =
  | "pending_payment"
  | "paid"
  | "collected"
  | "released"
  | "no_show";

export interface Reservation {
  id: string;
  batchId: string;
  buyerId: string;
  qty: number;
  unitPrice: number;
  amount: number;
  platformFee: number;
  tier: 1 | 2;
  status: ReservationStatus;
  createdAt: number;
  holdExpiresAt: number;
  paidAt?: number;
  collectedAt?: number;
  collectedQty?: number;
  pickupCode: string; // shown to buyer only; a hash in production (PRD §9)
  paymentRef?: string;
  failedAttempts: number;
}

export interface Buyer {
  id: string;
  name: string;
  kind: "household" | "vendor" | "pig_farm" | "poultry_farm" | "fish_farm" | "compost" | "food_bank";
  zone: string;
  lat: number;
  lng: number;
  noShows: number;
}

export interface StandingOrder {
  id: string;
  buyerId: string;
  categories: CategoryKey[];
  maxKgPerWeek: number;
  maxDistanceKm: number;
  acceptsMeat: boolean;
  active: boolean;
}

export interface ProductionRecord {
  supplierId: string;
  sku: string;
  date: string; // YYYY-MM-DD
  produced: number;
  surplus: number;
  unitCost: number;
  unitPrice?: number; // normal selling price per unit; used for sales value on the Finance page
}

export type Role = "seller" | "buyer" | "farm" | "admin";

/** A person who signs in. Sellers own a Supplier record; buyers and farms own a Buyer record. */
export interface User {
  id: string;
  phone: string; // E.164, e.g. +2348000000001. Phone is how people log in.
  email?: string; // lower-case; optional, collected at sign-up for receipts and reports
  name: string;
  role: Role;
  supplierId?: string;
  buyerId?: string;
  createdAt: number;
  demo?: boolean; // seeded demo account, one-tap login in demo mode
}

export interface Session {
  tokenHash: string; // sha256 of the cookie token; the raw token is never stored
  userId: string;
  createdAt: number;
  expiresAt: number;
}

export interface OtpChallenge {
  phone: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
  sentAt: number;
}

/** A buyer-side signal: something searched for, or a deal opened. No personal data is stored. */
export interface DemandSignal {
  id: string;
  kind: "search" | "view";
  term: string; // canonical product name, e.g. "Plantain"
  category?: CategoryKey;
  batchId?: string;
  supplierId?: string;
  results?: number; // searches only: how many live deals matched at the time
  zone: string;
  lat: number;
  lng: number;
  actor: string; // buyer id, or "v:<random visitor id>" for people not signed in
  at: number;
}

export interface DbState {
  users: User[];
  sessions: Session[];
  otps: OtpChallenge[];
  offsetMs: number;
  suppliers: Supplier[];
  buyers: Buyer[];
  batches: Batch[];
  reservations: Reservation[];
  events: BatchEvent[];
  standingOrders: StandingOrder[];
  production: ProductionRecord[];
  signals: DemandSignal[];
  nextEventId: number;
  log: { at: number; text: string; kind: "info" | "tier2" | "payment" | "ai" | "alert" }[];
}

/** A batch with computed fields, as sent to clients. */
export interface BatchView extends Batch {
  status: BatchStatus;
  hoursLeft: number;
  currentPrice: number;
  discountPct: number;
  tier: 1 | 2;
  tier2PricePerKg: number;
  qtyKg: number;
  supplier: Supplier;
  reservedQty: number;
}
