import { body, crossSite, error, onDevice } from "@/server/http";

/** { device, name } → { map }: the map of the repo that session is in. */
export async function POST(req: Request) {
  if (crossSite(req)) return error(403, "cross-site request");
  const { device, name } = await body(req);
  const res = await onDevice(device, "/v1/maps", {
    method: "POST",
    json: { name },
    // The first time reads the repo's whole history.
    timeoutMs: 120_000,
  });
  // The device carries on, and the next try joins the same run.
  return res.status === 504
    ? error(504, "Still reading the repo's history. Try again in a minute.")
    : res;
}
