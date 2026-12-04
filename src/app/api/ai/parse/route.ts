import { aiEnabled, lastAiError, parseListing } from "@/lib/ai";
import { AuthError, requireUser } from "@/lib/auth";
import { withState } from "@/lib/persist";

export async function POST(req: Request) {
  try {
    await withState(() => requireUser(req, ["seller"]));
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
  const { text, nowHour } = await req.json();
  if (!text || typeof text !== "string") return Response.json({ error: "text required" }, { status: 400 });
  const parsed = await parseListing(text.slice(0, 1000), Number(nowHour ?? new Date().getHours()));
  return Response.json({ parsed, aiEnabled: aiEnabled(), ...(parsed.source === "rules" && aiEnabled() ? { aiError: lastAiError } : {}) });
}
