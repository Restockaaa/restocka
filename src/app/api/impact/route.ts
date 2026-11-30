import { AuthError, requireUser } from "@/lib/auth";
import { withState } from "@/lib/persist";
import { MEAL_KG, co2AvoidedPerKg } from "@/lib/catalog";
import { db, now } from "@/lib/store";

/**
 * Typical Lagos price of commercial pig/poultry feed, ₦ per kg. An assumption used only to show a
 * farm what surplus saves them; replace with the farm's own feed price in the pilot.
 */
const MARKET_FEED_PRICE_PER_KG = 650;

/** Personal impact for a buyer or a farm, computed from their own collected orders. */
export async function GET(req: Request) {
  return withState(() => get(req));
}

function get(req: Request): Response {
  try {
    const user = requireUser(req, ["buyer", "farm"]);
    const s = db();
    const t = now();
    const mine = s.reservations
      .filter((r) => r.buyerId === user.buyerId)
      .map((r) => ({ r, b: s.batches.find((x) => x.id === r.batchId)! }))
      .filter((x) => x.b)
      .sort((a, b) => b.r.createdAt - a.r.createdAt);
    const done = mine.filter((x) => x.r.status === "collected");
    const kg = (x: (typeof mine)[number]) => (x.r.collectedQty ?? x.r.qty) * x.b.unitKg;
    const sum = (f: (x: (typeof mine)[number]) => number) => done.reduce((a, x) => a + f(x), 0);

    const totalKg = sum(kg);
    const spent = sum((x) => (x.r.collectedQty ?? x.r.qty) * x.r.unitPrice);
    const co2 = sum((x) => kg(x) * co2AvoidedPerKg(x.b.category, x.r.tier === 2 ? "fed_to_animals" : "collected"));
    const saved =
      user.role === "farm"
        ? Math.max(0, totalKg * MARKET_FEED_PRICE_PER_KG - spent)
        : sum((x) => (x.r.collectedQty ?? x.r.qty) * (x.b.originalPrice - x.r.unitPrice));

    // Last 6 weeks, oldest first
    const weeks = Array.from({ length: 6 }, (_, i) => {
      const end = t - (5 - i) * 7 * 86400_000;
      const start = end - 7 * 86400_000;
      const k = done.filter((x) => (x.r.collectedAt ?? x.r.createdAt) >= start && (x.r.collectedAt ?? x.r.createdAt) < end).reduce((a, x) => a + kg(x), 0);
      return { week: i === 5 ? "This wk" : `${5 - i}w ago`, kg: Math.round(k * 10) / 10 };
    });

    const supplierName = (id: string) => s.suppliers.find((x) => x.id === id)?.name ?? "";
    return Response.json({
      role: user.role,
      totals: {
        kg: Math.round(totalKg * 10) / 10,
        saved: Math.round(saved),
        spent: Math.round(spent),
        co2: Math.round(co2),
        meals: Math.round(totalKg / MEAL_KG),
        orders: done.length,
        sellers: new Set(done.map((x) => x.b.supplierId)).size,
      },
      feedPricePerKg: user.role === "farm" ? MARKET_FEED_PRICE_PER_KG : undefined,
      weeks,
      orders: mine.slice(0, 30).map(({ r, b }) => ({
        id: r.id,
        item: b.item,
        emoji: b.emoji,
        seller: supplierName(b.supplierId),
        qty: r.collectedQty ?? r.qty,
        unit: b.unit,
        kg: Math.round((r.collectedQty ?? r.qty) * b.unitKg * 10) / 10,
        paid: (r.collectedQty ?? r.qty) * r.unitPrice,
        saved: user.role === "farm" ? undefined : (r.collectedQty ?? r.qty) * (b.originalPrice - r.unitPrice),
        status: r.status,
        at: r.collectedAt ?? r.createdAt,
      })),
    });
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
