import { ask, target } from "@/server/devices";
import { error, noStore } from "@/server/http";

/** ?device= → the folders a new session can start in there. */
export async function GET(req: Request) {
  const device = target(new URL(req.url).searchParams.get("device"));
  if (!device) return error(404, "No such device");
  try {
    const res = await ask(device, "/v1/dirs");
    return Response.json(await res.json(), {
      status: res.status,
      headers: noStore,
    });
  } catch {
    return error(502, `${device.id} is offline`);
  }
}
