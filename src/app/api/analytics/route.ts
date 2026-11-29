import { computeKpis, forecastSku } from "@/lib/analytics";
import { computeDemand } from "@/lib/demand";
import { AuthError, requireUser } from "@/lib/auth";
import { withState } from "@/lib/persist";
import { db, now } from "@/lib/store";

/** Seller insights. A seller only ever sees their own business; the ReStocka team can see any or all. */
export async function GET(req: Request) {
  return withState(() => get(req));
}

function get(req: Request): Response {
  try {
    const user = requireUser(req, ["seller", "admin"]);
    const asked = new URL(req.url).searchParams.get("supplier") ?? "all";
    const supplierId = user.role === "seller" ? user.supplierId! : asked;
    const s = db();
    const t = now();
    const events = supplierId === "all" ? s.events : s.events.filter((e) => e.supplierId === supplierId);
    const skus = [...new Set(s.production.filter((p) => supplierId === "all" || p.supplierId === supplierId).map((p) => `${p.supplierId}|${p.sku}`))];
    const forecasts = skus.map((k) => {
      const [sid, sku] = k.split("|");
      return forecastSku(s.production, sid, sku, t);
    });
    return Response.json({ now: t, supplierId, ...computeKpis(events, t, 28), forecasts, demand: computeDemand(s, supplierId, t), hasHistory: events.length > 0 });
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
