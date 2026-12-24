import { body, crossSite, error, onDevice } from "@/server/http";

/** { device, name } → a `.thunder-vision/` folder for that session's project. */
export async function POST(req: Request) {
  if (crossSite(req)) return error(403, "cross-site request");
  const { device, name } = await body(req);
  return onDevice(device, "/v1/reports", { method: "POST", json: { name } });
}
