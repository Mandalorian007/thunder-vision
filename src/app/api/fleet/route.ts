import { fleet } from "@/hub/devices";
import { noStore } from "@/node/http";

/** Every device, its projects, and the sessions on the ones that answered. */
export async function GET() {
  return Response.json(await fleet(), { headers: noStore });
}
