import { body, crossSite, error } from "@/node/http";
import { onDevice } from "@/hub/relay";

/** { device, dir } → { map }: the map of that project's repo. */
export async function POST(req: Request) {
  if (crossSite(req)) return error(403, "cross-site request");
  const { device, dir } = await body(req);
  const res = await onDevice(device, "/v1/maps", {
    method: "POST",
    json: { dir },
    // The first time reads the repo's whole history.
    timeoutMs: 120_000,
  });
  // The device carries on, and the next try joins the same run.
  return res.status === 504
    ? error(504, "Still reading the repo's history. Try again in a minute.")
    : res;
}
