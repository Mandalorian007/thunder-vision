import { ask, fleet, target } from "./devices";
import { originMatchesHost } from "./origin";

/** What a device answers to a call it doesn't know; older ones say it too. */
export const NO_SUCH_CALL = "No such call";

export const noStore = { "Cache-Control": "no-store" };

export function error(status: number, message: string, extra?: object) {
  return Response.json({ error: message, ...extra }, { status });
}

/** Mutating calls: refuse anything not sent by this app's own page. */
export function crossSite(req: Request) {
  return !originMatchesHost(
    req.headers.get("origin"),
    req.headers.get("x-forwarded-host") ?? req.headers.get("host"),
  );
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const json = await req.json();
    return json && typeof json === "object" ? json : {};
  } catch {
    return {};
  }
}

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
