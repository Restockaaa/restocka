import { AuthError, DEMO_MODE, requireUser } from "@/lib/auth";
import { withState } from "@/lib/persist";
import * as store from "@/lib/store";
import type { User } from "@/lib/types";

/**
 * Every write goes through here, and every write checks who is asking:
 * sellers can only touch their own batches, buyers and farms only their own reservations
 * and standing orders. IDs sent by the browser are never trusted for ownership.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  return withState(() => handle(req, body), { write: true });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function handle(req: Request, body: any): Response {
  try {
    let result: unknown = null;
    const seller = () => {
      const u = requireUser(req, ["seller"]);
      if (!u.supplierId) throw new AuthError("This account has no business attached.", 403);
      return u as User & { supplierId: string };
    };
    const buyerOrFarm = () => {
      const u = requireUser(req, ["buyer", "farm"]);
      if (!u.buyerId) throw new AuthError("This account can't reserve food.", 403);
      return u as User & { buyerId: string };
    };
    const ownBatch = (u: { supplierId: string }, id: string) => {
      const b = store.getBatch(id);
      if (!b || b.supplierId !== u.supplierId) throw new AuthError("That batch isn't yours.", 403);
      return b;
    };
    const ownReservation = (u: { buyerId: string }, id: string) => {
      const r = store.getReservation(id);
      if (!r || r.buyerId !== u.buyerId) throw new AuthError("That order isn't yours.", 403);
      return r;
    };

    switch (body.type) {
      case "createBatch": {
        const u = seller();
        result = store.createBatch({ ...body.draft, supplierId: u.supplierId });
        break;
      }
      case "withdraw": {
        const u = seller();
        ownBatch(u, body.batchId);
        store.withdraw(body.batchId);
        break;
      }
      case "logSpoilage": {
        const u = seller();
        ownBatch(u, body.batchId);
        store.logSpoilage(body.batchId, body.outcome);
        break;
      }
      case "verifyPickup": {
        const u = seller();
        result = store.verifyPickup(u.supplierId, String(body.code), body.qty ? Number(body.qty) : undefined);
        break;
      }
      case "reserve": {
        const u = buyerOrFarm();
        const r = store.reserve(body.batchId, u.buyerId, Number(body.qty));
        // The pickup code is only revealed once paid (farm standing orders are invoiced, so already "paid").
        result = r.status === "paid" ? r : { ...r, pickupCode: undefined };
        break;
      }
      case "pay": {
        const u = buyerOrFarm();
        ownReservation(u, body.reservationId);
        result = store.pay(body.reservationId, body.method ?? "card");
        break;
      }
      case "cancel": {
        const u = buyerOrFarm();
        ownReservation(u, body.reservationId);
        store.cancelReservation(body.reservationId);
        break;
      }
      case "updateStandingOrder": {
        const u = requireUser(req, ["farm"]);
        const o = store.getStandingOrder(body.id);
        if (!o || o.buyerId !== u.buyerId) throw new AuthError("That standing order isn't yours.", 403);
        // Only these fields can change; owner and id stay fixed.
        const p = body.patch ?? {};
        const patch: Record<string, unknown> = {};
        if (Array.isArray(p.categories)) patch.categories = p.categories;
        if (Number.isFinite(p.maxKgPerWeek)) patch.maxKgPerWeek = Math.max(10, Math.min(5000, p.maxKgPerWeek));
        if (Number.isFinite(p.maxDistanceKm)) patch.maxDistanceKm = Math.max(1, Math.min(60, p.maxDistanceKm));
        if (typeof p.acceptsMeat === "boolean") patch.acceptsMeat = p.acceptsMeat;
        if (typeof p.active === "boolean") patch.active = p.active;
        store.updateStandingOrder(body.id, patch);
        break;
      }
      // Demo controls for judges: move the clock, reset the data.
      case "advance":
        if (!DEMO_MODE) throw new AuthError("Demo controls are off.", 403);
        store.advance(Math.max(0.25, Math.min(24, Number(body.hours) || 1)));
        break;
      case "reset":
        if (!DEMO_MODE) throw new AuthError("Demo controls are off.", 403);
        store.reset();
        break;
      default:
        return Response.json({ error: "Unknown action" }, { status: 400 });
    }
    return Response.json({ ok: true, result });
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof store.ActionError) return Response.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
