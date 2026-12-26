import { body, crossSite, error } from "@/node/http";
import { onDevice } from "@/hub/relay";

/** { device } → it pulls and releases the latest, in a session of its own. */
export async function POST(req: Request) {
  if (crossSite(req)) return error(403, "cross-site request");
  const { device } = await body(req);
  return onDevice(device, "/v1/update", { method: "POST", json: {} });
}
