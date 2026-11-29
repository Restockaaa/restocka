import { gradePhoto } from "@/lib/ai";
import { AuthError, requireUser } from "@/lib/auth";
import { withState } from "@/lib/persist";

export async function POST(req: Request) {
  try {
    await withState(() => requireUser(req, ["seller"]));
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
  const { image, features } = await req.json();
  if (!image || typeof image !== "string" || image.length > 4_000_000) return Response.json({ error: "image required (max ~3 MB)" }, { status: 400 });
  return Response.json(await gradePhoto(image, features));
}
