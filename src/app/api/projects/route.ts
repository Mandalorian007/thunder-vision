import { body, crossSite, error } from "@/node/http";
import { onDevice } from "@/hub/relay";

/** { device, name } → a new, empty repo in that device's root: { dir }. */
export async function POST(req: Request) {
  if (crossSite(req)) return error(403, "cross-site request");
  const { device, name } = await body(req);
  return onDevice(device, "/v1/projects", { method: "POST", json: { name } });
}
