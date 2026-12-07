import { ask, target } from "@/server/devices";
import { crossSite, error, noStore } from "@/server/http";
import { MAX_UPLOAD_BYTES } from "@/server/uploads";

const tooBig = () =>
  error(413, `Over the ${MAX_UPLOAD_BYTES / 1024 / 1024} MB limit`);

/**
 * ?device=, the file itself as the body, its name in X-File-Name
 * (URI-encoded) → { path } on that device, for typing into a session there.
 */
export async function POST(req: Request) {
  if (crossSite(req)) return error(403, "cross-site request");
  const device = target(new URL(req.url).searchParams.get("device"));
  if (!device) return error(404, "No such device");
  if (Number(req.headers.get("content-length")) > MAX_UPLOAD_BYTES) {
    return tooBig();
  }
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > MAX_UPLOAD_BYTES) return tooBig();
  try {
    const res = await ask(device, "/v1/uploads", {
      method: "POST",
      body: bytes,
      headers: { "X-File-Name": req.headers.get("x-file-name") ?? "" },
      timeoutMs: 60_000,
    });
    return Response.json(await res.json(), {
      status: res.status,
      headers: noStore,
    });
  } catch {
    return error(502, `${device.id} is offline`);
  }
}
