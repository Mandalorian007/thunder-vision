import type { Fleet } from "@/shared/devices";

/** A call that changes something. Throws with the server's own words. */
export async function call<T = Fleet>(
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body: object,
): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `It failed (${res.status})`);
  return data;
}
