import { body, error } from "@/server/http";
import { codeMatches, join } from "@/server/pairing";

/**
 * From `pnpm pair` on a new machine, never a page. { code, name, url } asks
 * whether the machine would be let in; with a { secret } it is added → { id }.
 * The code stands in for the same-origin check the other calls have.
 */
export async function POST(req: Request) {
  if (req.headers.has("origin") || req.headers.has("sec-fetch-site")) {
    return error(403, "browsers are not allowed");
  }
  const input = await body(req);
  if (!codeMatches(input.code)) {
    return error(403, "That code is wrong or has run out. Get a new one.");
  }
  const added = await join(input);
  return "error" in added ? error(400, added.error!) : Response.json(added);
}
