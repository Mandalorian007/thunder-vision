import type { ServerResponse } from "node:http";
import { Readable, type Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";

/**
 * Passes a reply's body on as it comes, since a map's live feed never ends.
 * A reader who leaves also ends the call the body comes from.
 */
export async function sendBody(
  reply: Response,
  res: ServerResponse,
  through: Transform[] = [],
) {
  if (!reply.body) {
    res.end();
    return;
  }
  // Or an event stream's headers would wait for its first event.
  res.flushHeaders();
  const from = Readable.fromWeb(reply.body as ReadableStream);
  try {
    await pipeline([from, ...through, res]);
  } catch (err) {
    if (!res.destroyed) throw err;
  }
}
