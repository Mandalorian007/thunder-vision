import { body, crossSite, error } from "@/node/http";
import { onDevice } from "@/hub/relay";

/** { device, dir } → a `.thunder-vision/` folder for that project. */
export async function POST(req: Request) {
  if (crossSite(req)) return error(403, "cross-site request");
  const { device, dir } = await body(req);
  return onDevice(device, "/v1/reports", { method: "POST", json: { dir } });
}
