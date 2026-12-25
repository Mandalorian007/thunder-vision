import { toDeviceId } from "@/lib/devices";
import { fleet, forget, targets } from "@/server/devices";
import { body, crossSite, error, noStore } from "@/server/http";
import { paired, savePaired } from "@/server/paired";

// Only machines added from the page; one listed in config.toml is changed there.
const notPaired = () => error(404, "That machine wasn't added from here");

/** { device, to } → what the hub calls it. */
export async function PATCH(req: Request) {
  if (crossSite(req)) return error(403, "cross-site request");
  const { device, to } = await body(req);
  if (typeof to !== "string" || !to.trim()) {
    return error(400, "New name is required");
  }
  const id = toDeviceId(to);
  const list = paired();
  const one = list.find((p) => p.id === device);
  if (!one) return notPaired();
  if (id !== one.id && targets().some((t) => t.id === id)) {
    return error(409, `There is already a machine called ${id}`);
  }
  savePaired(list.map((p) => (p === one ? { ...p, id } : p)));
  forget(one.id);
  return Response.json({ id, ...(await fleet()) }, { headers: noStore });
}

/** { device } → the hub forgets its address and secret. */
export async function DELETE(req: Request) {
  if (crossSite(req)) return error(403, "cross-site request");
  const { device } = await body(req);
  const list = paired();
  const one = list.find((p) => p.id === device);
  if (!one) return notPaired();
  savePaired(list.filter((p) => p !== one));
  forget(one.id);
  return Response.json(await fleet(), { headers: noStore });
}
