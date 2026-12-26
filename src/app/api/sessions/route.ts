import { body, crossSite, error } from "@/node/http";
import { onDevice } from "@/hub/relay";

/** These change tmux state, so refuse anything not sent by this app's page. */
async function change(req: Request, method: string) {
  if (crossSite(req)) return error(403, "cross-site request");
  const { device, ...input } = await body(req);
  return onDevice(device, "/v1/sessions", { method, json: input });
}

/** { device, dir, prompt?, shell? } → a new session in that project. */
export const POST = (req: Request) => change(req, "POST");
/** { device, name, to } → rename-session. */
export const PATCH = (req: Request) => change(req, "PATCH");
/** { device, name } → kill-session. */
export const DELETE = (req: Request) => change(req, "DELETE");
