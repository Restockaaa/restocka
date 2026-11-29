import { AuthError, checkCode, createAccount, createSession, findUserByPhone, publicMe, sessionCookie, type SignupDetails } from "@/lib/auth";
import { withState } from "@/lib/persist";

/** Step 2: check the code. Logs in an existing account, or creates one when sign-up details are sent. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  return withState(() => verify(body), { write: true });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function verify(body: any): Response {
  try {
    const phone = checkCode(String(body.phone ?? ""), String(body.code ?? ""));
    let user = findUserByPhone(phone);
    if (!user) {
      if (!body.signup) throw new AuthError("There's no account with this number yet. Create one instead.", 404);
      user = createAccount(phone, body.signup as SignupDetails);
    }
    const token = createSession(user.id);
    return Response.json({ ok: true, me: publicMe(user) }, { headers: { "Set-Cookie": sessionCookie(token) } });
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
