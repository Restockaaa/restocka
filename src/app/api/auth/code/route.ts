import { AuthError, requestCode } from "@/lib/auth";
import { withState } from "@/lib/persist";

/** Step 1 of log-in or sign-up: send a 6-digit code to the phone. */
export async function POST(req: Request) {
  const { phone, mode, email } = await req.json().catch(() => ({}));
  return withState(() => send(phone, mode, email), { write: true });
}

function send(phone: unknown, mode: unknown, email: unknown): Response {
  try {
    const out = requestCode(String(phone ?? ""), mode === "signup" ? "signup" : "login", email);
    return Response.json({ ok: true, phone: out.phone, demoCode: out.demoCode });
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
