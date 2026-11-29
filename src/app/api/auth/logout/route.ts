import { clearedCookie, endSession, sessionToken } from "@/lib/auth";
import { withState } from "@/lib/persist";

export async function POST(req: Request) {
  await withState(() => endSession(sessionToken(req)), { write: true });
  return Response.json({ ok: true }, { headers: { "Set-Cookie": clearedCookie } });
}
