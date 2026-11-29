import { DEMO_MODE, currentUser, publicMe } from "@/lib/auth";
import { withState } from "@/lib/persist";

export async function GET(req: Request) {
  return withState(() => Response.json({ me: publicMe(currentUser(req)), demoMode: DEMO_MODE }));
}
