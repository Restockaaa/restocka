import { co2AvoidedPerKg } from "@/lib/catalog";
import { AuthError, requireUser } from "@/lib/auth";
import { withState } from "@/lib/persist";
import { db } from "@/lib/store";


/** ESG / waste-data export (Enterprise tier): the raw event ledger with CO2e per row. */
export async function GET(req: Request) {
  return withState(() => get(req));
}

function get(req: Request): Response {
  let supplier: string;
  try {
    const user = requireUser(req, ["seller", "admin"]);
    supplier = user.role === "seller" ? user.supplierId! : (new URL(req.url).searchParams.get("supplier") ?? "all");
  } catch (e) {
    if (e instanceof AuthError) return new Response(e.message, { status: e.status });
    throw e;
  }
  const s = db();
  const rows = s.events.filter((e) => supplier === "all" || e.supplierId === supplier);
  const header = "event_id,timestamp,supplier,category,event_type,tier,qty,kg,value_ngn,co2e_kg_avoided";
  const diverted = new Set(["collected", "fed_to_animals", "donated", "composted"]);
  const lines = rows.map((e) => {
    const sup = s.suppliers.find((x) => x.id === e.supplierId)?.name ?? e.supplierId;
    const co2 = diverted.has(e.type) ? (e.kg * co2AvoidedPerKg(e.category, e.type)).toFixed(2) : "0";
    return [e.id, new Date(e.at).toISOString(), `"${sup}"`, e.category, e.type, e.tier, e.qty, e.kg.toFixed(2), e.valueNgn, co2].join(",");
  });
  return new Response([header, ...lines].join("\n"), {
    headers: { "content-type": "text/csv", "content-disposition": `attachment; filename="restocka-impact-${supplier}.csv"` },
  });
}
