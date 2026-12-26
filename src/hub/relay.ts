import { error, NO_SUCH_CALL, noStore } from "../node/http";
import { ask, fleet, target } from "./devices";

/**
 * Passes a mutating call on to the device it names and answers with the
 * device's own reply plus the whole fleet as it is afterwards, which is what
 * the page redraws from.
 */
export async function onDevice(
  id: unknown,
  path: string,
  opts: Parameters<typeof ask>[2],
) {
  const device = target(id);
  if (!device) return error(404, "No such device");
  let res: Response;
  try {
    res = await ask(device, path, opts);
  } catch (err) {
    return err instanceof DOMException && err.name === "TimeoutError"
      ? error(504, `${device.id} is taking too long`)
      : error(502, `${device.id} is offline`);
  }
  const reply = await res.json().catch(() => ({}));
  // Its release is from before this call existed.
  if (res.status === 404 && reply.error === NO_SUCH_CALL) {
    return error(501, `${device.id} needs an update for that`);
  }
  if (!res.ok) return Response.json(reply, { status: res.status });
  return Response.json(
    { ...reply, ...(await fleet()) },
    { status: res.status, headers: noStore },
  );
}
