import { DEMO_MODE, createSession, demoAccounts, publicMe, sessionCookie } from "@/lib/auth";
import { withState } from "@/lib/persist";
import { db } from "@/lib/store";

/** Demo mode only: list the seeded demo accounts, and log in as one with a single tap. */
export async function GET() {
  if (!DEMO_MODE) return Response.json({ accounts: [] });
  return withState(() => Response.json({ accounts: demoAccounts() }));
}

export async function POST(req: Request) {
  if (!DEMO_MODE) return Response.json({ error: "Demo log-in is turned off." }, { status: 403 });
  const { userId } = await req.json().catch(() => ({}));
  return withState(
    () => {
      const user = db().users.find((u) => u.id === userId && u.demo);
      if (!user) return Response.json({ error: "Demo account not found." }, { status: 404 });
      const token = createSession(user.id);
      return Response.json({ ok: true, me: publicMe(user) }, { headers: { "Set-Cookie": sessionCookie(token) } });
    },
    { write: true },
  );
}
