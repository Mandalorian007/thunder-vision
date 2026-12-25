import { ask, target } from "@/server/devices";
import { error, noStore } from "@/server/http";

/** ?device=&dir= → that project's latest commits. */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const device = target(params.get("device"));
  if (!device) return error(404, "No such device");
  const dir = encodeURIComponent(params.get("dir") ?? "");
  try {
    const res = await ask(device, `/v1/commits?dir=${dir}`);
    return Response.json(await res.json(), {
      status: res.status,
      headers: noStore,
    });
  } catch {
    return error(502, `${device.id} is offline`);
  }
}
