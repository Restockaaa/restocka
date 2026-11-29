import { currentUser } from "@/lib/auth";
import { ZONES } from "@/lib/catalog";
import { withState } from "@/lib/persist";
import { db, trackSignal } from "@/lib/store";

const DEFAULT = { zone: "Akoka", ...ZONES.Akoka };

/**
 * Buyer-side demand signals: searches and deals opened. Only buyers and people not signed in are
 * counted (sellers browsing their own market would skew it). No personal data is stored: a buyer id
 * or a random visitor id, the area, the product.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const kind = body.kind === "view" ? "view" : body.kind === "search" ? "search" : null;
  if (!kind) return Response.json({ ok: false }, { status: 400 });
  const visitor = typeof body.visitor === "string" && /^[a-z0-9]{8,32}$/i.test(body.visitor) ? body.visitor : null;
  const recorded = await withState(
    () => {
      const u = currentUser(req);
      if (u && u.role !== "buyer") return false;
      if (!u && !visitor) return false;
      const buyer = u?.buyerId ? db().buyers.find((b) => b.id === u.buyerId) : undefined;
      const spot = buyer ? { zone: buyer.zone, lat: buyer.lat, lng: buyer.lng } : DEFAULT;
      return trackSignal({
        kind,
        text: typeof body.text === "string" ? body.text.slice(0, 40) : undefined,
        batchId: typeof body.batchId === "string" ? body.batchId : undefined,
        results: Number(body.results) || 0,
        actor: u ? u.buyerId ?? u.id : `v:${visitor}`,
        zone: spot.zone,
        lat: spot.lat,
        lng: spot.lng,
      });
    },
    { write: true },
  );
  return Response.json({ ok: true, recorded });
}
