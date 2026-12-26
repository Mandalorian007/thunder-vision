import { crossSite, error, noStore } from "@/node/http";
import { newCode } from "@/hub/pairing";

/** → { code, expiresAt }, for `pnpm pair` on a new machine. */
export async function POST(req: Request) {
  if (crossSite(req)) return error(403, "cross-site request");
  return Response.json(newCode(), { headers: noStore });
}
