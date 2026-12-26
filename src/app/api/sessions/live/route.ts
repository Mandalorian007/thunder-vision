import { body, crossSite, error } from "@/node/http";
import { onDevice } from "@/hub/relay";

/** { device, name } → out of copy mode, back to live output. */
export async function POST(req: Request) {
  if (crossSite(req)) return error(403, "cross-site request");
  const { device, ...input } = await body(req);
  return onDevice(device, "/v1/sessions/live", { method: "POST", json: input });
}
