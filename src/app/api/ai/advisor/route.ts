import { advisorAiEnabled, aiPlan, buildFacts, rulesPlan, type AdvisorFacts } from "@/lib/advisor";
import { AuthError, requireUser } from "@/lib/auth";
import { withState } from "@/lib/persist";
import { db, now } from "@/lib/store";

/**
 * Tomorrow's plan for one seller. `?ai=0` returns the instant rule-based plan; the default asks
 * Claude to word it (cached), falling back to the rules if AI is off or fails.
 * Sellers only get their own plan; the ReStocka team can ask for any seller.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  let facts: AdvisorFacts | null;
  try {
    facts = await withState(() => {
      const u = requireUser(req, ["seller", "admin"]);
      const supplierId = u.role === "seller" ? u.supplierId : url.searchParams.get("supplier");
      if (!supplierId || supplierId === "all") throw new AuthError("Choose a seller to see their plan.", 400);
      return buildFacts(db(), supplierId, now());
    });
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
  if (!facts) return Response.json({ error: "Seller not found." }, { status: 404 });
  const useAi = url.searchParams.get("ai") !== "0";
  const { plan, source } = useAi ? await aiPlan(facts) : { plan: rulesPlan(facts), source: "rules" as const };
  return Response.json({ plan, source, aiEnabled: advisorAiEnabled(), sampleDemand: facts.sampleDemand, tomorrow: facts.tomorrow });
}
