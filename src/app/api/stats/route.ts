import { ask, target } from "@/server/devices";
import { error, noStore } from "@/server/http";

/**
 * ?device= → its CPU, memory and disk over the last half hour, or null when
 * it has none to give (just started, or a version from before it kept any).
 */
export async function GET(req: Request) {
  const device = target(new URL(req.url).searchParams.get("device"));
  if (!device) return error(404, "No such device");
  try {
    const res = await ask(device, "/v1/stats", { timeoutMs: 5000 });
    if (res.status === 404) return Response.json(null, { headers: noStore });
    return Response.json(await res.json(), {
      status: res.status,
      headers: noStore,
    });
  } catch {
    return error(502, `${device.id} is offline`);
  }
}
