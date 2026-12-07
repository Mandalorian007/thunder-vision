import { ask, fleet, target } from "@/server/devices";
import { body, crossSite, error, noStore } from "@/server/http";

/**
 * { ids } → the sidebar order, top first, across devices. Ids that aren't
 * sessions are dropped; sessions left out keep their place after the rest.
 * Each device is told the places of its own.
 */
export async function PUT(req: Request) {
  if (crossSite(req)) return error(403, "cross-site request");
  const { ids } = await body(req);
  if (!Array.isArray(ids) || !ids.every((n) => typeof n === "string")) {
    return error(400, "ids is required");
  }
  const { sessions } = await fleet();
  const known = new Map(sessions.map((s) => [s.id, s]));
  const listed = [...new Set(ids as string[])].filter((id) => known.has(id));
  const rest = sessions.map((s) => s.id).filter((id) => !listed.includes(id));

  const places = new Map<string, Record<string, number>>();
  [...listed, ...rest].forEach((id, place) => {
    const s = known.get(id)!;
    places.set(s.device, { ...places.get(s.device), [s.name]: place });
  });
  await Promise.all(
    [...places].map(async ([id, mine]) => {
      const device = target(id);
      if (!device) return;
      // One device missing its turn leaves its rows where they were.
      await ask(device, "/v1/sessions/order", {
        method: "PUT",
        json: { places: mine },
      }).catch(() => null);
    }),
  );
  return Response.json(await fleet(), { headers: noStore });
}
