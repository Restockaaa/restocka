import { computeKpis } from "@/lib/analytics";
import { withState } from "@/lib/persist";
import { db, now } from "@/lib/store";

/** Public, pilot-wide headline numbers for the homepage. Totals only; no single seller's data. */
export async function GET() {
  return withState(() => {
    const { kpis } = computeKpis(db().events, now(), 28);
    const pick = ["kg", "ngn", "co2", "sell"];
    return Response.json({ kpis: kpis.filter((k) => pick.includes(k.key)) });
  });
}
