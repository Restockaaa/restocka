import { currentUser } from "@/lib/auth";
import { withState } from "@/lib/persist";
import { snapshot } from "@/lib/store";

export async function GET(req: Request) {
  // Pickup codes are only ever revealed to the signed-in buyer who owns them.
  return withState(() => Response.json(snapshot(currentUser(req)?.buyerId)));
}
