import { fleet } from "@/server/devices";
import { noStore } from "@/server/http";

/** Every device, its projects, and the sessions on the ones that answered. */
export async function GET() {
  return Response.json(await fleet(), { headers: noStore });
}
