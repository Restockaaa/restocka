import { AuthError, requireUser } from "@/lib/auth";
import { creditReport } from "@/lib/credit";
import { withState } from "@/lib/persist";
import { db, now } from "@/lib/store";

/** A seller's credit readiness, green rating and lender statement. Sellers only see their own. */
export async function GET(req: Request) {
  return withState(() => {
    try {
      const user = requireUser(req, ["seller", "admin"]);
      const s = db();
      const supplierId = user.role === "seller" ? user.supplierId! : (new URL(req.url).searchParams.get("supplier") ?? s.suppliers[0]?.id);
      const report = creditReport(s, supplierId, now());
      if (!report) return Response.json({ error: "Business not found" }, { status: 404 });
      return Response.json(report);
    } catch (e) {
      if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
      throw e;
    }
  });
}
