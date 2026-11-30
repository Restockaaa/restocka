import { AuthError, DEMO_MODE, currentUser, publicMe, requireUser, setEmail } from "@/lib/auth";
import { withState } from "@/lib/persist";

export async function GET(req: Request) {
  return withState(() => Response.json({ me: publicMe(currentUser(req)), demoMode: DEMO_MODE }));
}

/** Update your own account. For now: { email } ("" removes it). */
export async function PATCH(req: Request) {
  const body = await req.json().catch(() => ({}));
  return withState(
    () => {
      try {
        const user = requireUser(req);
        if (!("email" in body)) throw new AuthError("Nothing to update.");
        setEmail(user, body.email);
        return Response.json({ ok: true, me: publicMe(user) });
      } catch (e) {
        if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
        throw e;
      }
    },
    { write: true },
  );
}
