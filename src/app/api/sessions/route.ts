import { fleet } from "@/server/devices";
import { body, crossSite, error, noStore, onDevice } from "@/server/http";

/** Every device, and the sessions on the ones that answered. */
export async function GET() {
  return Response.json(await fleet(), { headers: noStore });
}

/** These change tmux state, so refuse anything not sent by this app's page. */
async function change(req: Request, method: string, timeoutMs?: number) {
  if (crossSite(req)) return error(403, "cross-site request");
  const { device, ...input } = await body(req);
  return onDevice(device, "/v1/sessions", { method, json: input, timeoutMs });
}

/**
 * { device, dir, create?, git?, clone?, name?, command? } → new detached
 * session there. A clone can take minutes, so this one waits.
 */
export const POST = (req: Request) => change(req, "POST", 6 * 60_000);
/** { device, name, to } → rename-session. */
export const PATCH = (req: Request) => change(req, "PATCH");
/** { device, name } → kill-session. */
export const DELETE = (req: Request) => change(req, "DELETE");
