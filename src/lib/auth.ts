import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { ZONES } from "./catalog";
import { db } from "./store";
import type { Buyer, CategoryKey, Role, Supplier, SupplierType, User } from "./types";

/**
 * Phone-number sign-in with one-time codes (PRD §7: phone-verified accounts).
 *
 * Demo mode: no SMS provider is connected, so the code is returned to the browser and shown on
 * screen, and seeded demo accounts can log in with one tap. Demo mode is on in development and
 * off in production unless RESTOCKA_DEMO=1. In the pilot, swap `deliverCode` for an SMS / WhatsApp
 * provider and turn demo mode off.
 */
export const DEMO_MODE = process.env.RESTOCKA_DEMO === "1" || process.env.NODE_ENV !== "production";

export const SESSION_COOKIE = "rs_session";
const SESSION_DAYS = 30;
const CODE_TTL_MS = 10 * 60_000;
const RESEND_AFTER_MS = 30_000;
const MAX_CODE_ATTEMPTS = 5;
const SECRET = process.env.RESTOCKA_AUTH_SECRET ?? "restocka-dev-secret-change-me";

export class AuthError extends Error {
  /** Keep changes made before the error, e.g. a wrong code still counts as an attempt. */
  keepChanges = true;
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const codeHash = (phone: string, code: string) => sha256(`${SECRET}:${phone}:${code}`);
const realNow = () => Date.now(); // auth expiry uses wall-clock time, not the demo clock

/** Accepts 0803…, 803…, 234803…, +234 803… and returns +234XXXXXXXXXX, or null. */
export function normalizePhone(input: string): string | null {
  const d = String(input).replace(/\D/g, "");
  let local = d;
  if (d.startsWith("234")) local = d.slice(3);
  else if (d.startsWith("0")) local = d.slice(1);
  if (!/^[789]\d{9}$/.test(local)) return null;
  return `+234${local}`;
}

export function findUserByPhone(phone: string) {
  return db().users.find((u) => u.phone === phone);
}

/** Returns the email lower-cased, "" when left blank, or null when it isn't a valid address. */
export function normalizeEmail(input: unknown): string | null {
  const e = String(input ?? "").trim().toLowerCase();
  if (!e) return "";
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e)) return null;
  return e;
}

/** Checks an email given at sign-up: valid and not already on another account. */
export function checkSignupEmail(input: unknown): string | undefined {
  const email = normalizeEmail(input);
  if (email === null) throw new AuthError("That email doesn't look right. Check it, or leave it blank.");
  if (email && db().users.some((u) => u.email === email)) throw new AuthError("This email is already on another account. Log in with that account's phone number instead.", 409);
  return email || undefined;
}

// ------------------------------------------------------------------ one-time codes

export function requestCode(rawPhone: string, mode: "login" | "signup", email?: unknown) {
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new AuthError("Enter a valid Nigerian phone number, e.g. 0803 123 4567.");
  const existing = findUserByPhone(phone);
  if (mode === "login" && !existing) throw new AuthError("There's no account with this number yet. Create one instead.", 404);
  if (mode === "signup" && existing) throw new AuthError("This number already has an account. Log in instead.", 409);
  if (mode === "signup") checkSignupEmail(email); // fail before the code is sent, not after

  const s = db();
  const prev = s.otps.find((o) => o.phone === phone);
  if (prev && realNow() - prev.sentAt < RESEND_AFTER_MS) {
    const wait = Math.ceil((RESEND_AFTER_MS - (realNow() - prev.sentAt)) / 1000);
    throw new AuthError(`Please wait ${wait} seconds before asking for another code.`, 429);
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  s.otps = s.otps.filter((o) => o.phone !== phone && o.expiresAt > realNow());
  s.otps.push({ phone, codeHash: codeHash(phone, code), expiresAt: realNow() + CODE_TTL_MS, attempts: 0, sentAt: realNow() });
  deliverCode(phone, code);
  return { phone, demoCode: DEMO_MODE ? code : undefined };
}

/** Pilot: send by SMS or WhatsApp here. The demo only logs that a code was issued. */
function deliverCode(phone: string, _code: string) {
  void _code;
  console.log(`[auth] sign-in code issued for ${phone.slice(0, 7)}•••${phone.slice(-2)}`);
}

export function checkCode(rawPhone: string, code: string) {
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new AuthError("Enter a valid phone number.");
  const s = db();
  const otp = s.otps.find((o) => o.phone === phone);
  if (!otp || otp.expiresAt < realNow()) throw new AuthError("This code has expired. Ask for a new one.", 410);
  if (otp.attempts >= MAX_CODE_ATTEMPTS) throw new AuthError("Too many wrong codes. Ask for a new one.", 429);
  otp.attempts++;
  const a = Buffer.from(codeHash(phone, String(code).trim()));
  const b = Buffer.from(otp.codeHash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    const left = MAX_CODE_ATTEMPTS - otp.attempts;
    throw new AuthError(left > 0 ? `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong codes. Ask for a new one.", 401);
  }
  s.otps = s.otps.filter((o) => o !== otp); // single use
  return phone;
}

/** Adds, changes or (with a blank value) removes the signed-in user's email. Phone stays the login. */
export function setEmail(user: User, input: unknown) {
  const email = normalizeEmail(input);
  if (email === null) throw new AuthError("That email doesn't look right.");
  if (email && db().users.some((u) => u.email === email && u.id !== user.id)) throw new AuthError("This email is already on another account.", 409);
  if (email) user.email = email;
  else delete user.email;
}

// ------------------------------------------------------------------ sign-up

export interface SignupDetails {
  role: Exclude<Role, "admin">;
  name: string;
  businessName?: string;
  businessType?: SupplierType;
  farmKind?: "pig_farm" | "poultry_farm" | "fish_farm" | "compost";
  zone: string;
  email?: string;
  categories?: CategoryKey[];
}

const clean = (v: unknown, max = 60) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const rid = (p: string) => `${p}-${randomBytes(5).toString("hex")}`;

export function createAccount(phone: string, d: SignupDetails): User {
  const s = db();
  if (findUserByPhone(phone)) throw new AuthError("This number already has an account. Log in instead.", 409);
  const name = clean(d.name, 40);
  if (name.length < 2) throw new AuthError("Tell us your name.");
  if (!["seller", "buyer", "farm"].includes(d.role)) throw new AuthError("Choose how you'll use ReStocka.");
  const zone = ZONES[d.zone] ? d.zone : null;
  if (!zone) throw new AuthError("Choose your area.");
  const email = checkSignupEmail(d.email);
  const z = ZONES[zone];
  // Small offset so new accounts in the same area don't sit on one map pin.
  const jitter = () => (Math.random() - 0.5) * 0.008;
  const user: User = { id: rid("u"), phone, name, role: d.role, createdAt: realNow() };
  if (email) user.email = email;

  if (d.role === "seller") {
    const business = clean(d.businessName, 50);
    if (business.length < 2) throw new AuthError("Add your business name.");
    const type: SupplierType = ["bakery", "market_trader", "supermarket", "restaurant"].includes(d.businessType as string) ? (d.businessType as SupplierType) : "market_trader";
    const sup: Supplier = {
      id: rid("sup"),
      name: `${business} · ${zone}`,
      owner: name,
      type,
      zone,
      lat: z.lat + jitter(),
      lng: z.lng + jitter(),
      verified: false,
      rating: 0,
      channel: type === "market_trader" ? "whatsapp" : "web",
    };
    s.suppliers.push(sup);
    user.supplierId = sup.id;
  } else {
    const kind: Buyer["kind"] = d.role === "farm" ? (["pig_farm", "poultry_farm", "fish_farm", "compost"].includes(d.farmKind as string) ? d.farmKind! : "pig_farm") : "household";
    const label = d.role === "farm" ? clean(d.businessName, 50) || `${name}'s farm` : name;
    const buyer: Buyer = { id: rid("buy"), name: `${label} · ${zone}`, kind, zone, lat: z.lat + jitter(), lng: z.lng + jitter(), noShows: 0 };
    s.buyers.push(buyer);
    user.buyerId = buyer.id;
    if (d.role === "farm") {
      const allowed: CategoryKey[] = ["bread", "pastry", "tomato", "vegetables", "fruit", "prepared_meal"];
      const cats = (d.categories ?? []).filter((c) => allowed.includes(c));
      s.standingOrders.push({
        id: rid("so"),
        buyerId: buyer.id,
        categories: cats.length ? cats : ["bread", "tomato", "vegetables"],
        maxKgPerWeek: 200,
        maxDistanceKm: 25,
        acceptsMeat: kind === "compost",
        active: true,
      });
    }
  }
  s.users.push(user);
  s.log.unshift({ at: realNow(), text: `New ${user.role} account: ${name}.`, kind: "info" });
  return user;
}

// ------------------------------------------------------------------ sessions

export function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const s = db();
  const t = realNow();
  s.sessions = s.sessions.filter((x) => x.expiresAt > t);
  s.sessions.push({ tokenHash: sha256(token), userId, createdAt: t, expiresAt: t + SESSION_DAYS * 86400_000 });
  return token;
}

export function endSession(token: string | undefined) {
  if (!token) return;
  const h = sha256(token);
  db().sessions = db().sessions.filter((x) => x.tokenHash !== h);
}

function readCookie(req: Request, name: string) {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

export function sessionToken(req: Request) {
  return readCookie(req, SESSION_COOKIE);
}

/** The signed-in user for this request, or null. */
export function currentUser(req: Request): User | null {
  const token = sessionToken(req);
  if (!token) return null;
  const h = sha256(token);
  const sess = db().sessions.find((x) => x.tokenHash === h && x.expiresAt > realNow());
  if (!sess) return null;
  return db().users.find((u) => u.id === sess.userId) ?? null;
}

export function requireUser(req: Request, roles?: Role[]): User {
  const u = currentUser(req);
  if (!u) throw new AuthError("Please log in first.", 401);
  if (roles && !roles.includes(u.role)) throw new AuthError("Your account can't do that.", 403);
  return u;
}

export function sessionCookie(token: string) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`;
}

export const clearedCookie = `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

/** What the browser is allowed to know about the signed-in user. */
export function publicMe(u: User | null) {
  if (!u) return null;
  const s = db();
  const supplier = u.supplierId ? s.suppliers.find((x) => x.id === u.supplierId) : undefined;
  const buyer = u.buyerId ? s.buyers.find((x) => x.id === u.buyerId) : undefined;
  return {
    id: u.id,
    name: u.name,
    role: u.role,
    phone: u.phone.slice(0, 7) + "•••" + u.phone.slice(-3),
    email: u.email ? u.email.replace(/^(.{1,2})[^@]*/, "$1•••") : undefined,
    supplierId: u.supplierId,
    buyerId: u.buyerId,
    supplier,
    buyer,
    createdAt: u.createdAt,
  };
}

export type Me = NonNullable<ReturnType<typeof publicMe>>;

export function demoAccounts() {
  return db()
    .users.filter((u) => u.demo)
    .map((u) => {
      const me = publicMe(u)!;
      return { id: u.id, name: u.name, role: u.role, business: me.supplier?.name ?? me.buyer?.name ?? "Pilot-wide view" };
    });
}
