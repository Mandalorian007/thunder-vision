import { body, crossSite, error, onDevice } from "@/server/http";

/** { device, name } → { map }: the map of the repo that session is in. */
export async function POST(req: Request) {
  if (crossSite(req)) return error(403, "cross-site request");
  const { device, name } = await body(req);
  return onDevice(device, "/v1/maps", {
    method: "POST",
    json: { name },
    // The first time reads the repo's whole history.
    timeoutMs: 120_000,
  });
}
