import { headers } from "next/headers";
import { connection } from "next/server";
import { ThunderVision } from "@/features/shell/thunder-vision";
import type { Viewer } from "@/features/shell/user-menu";
import { fleet } from "@/hub/devices";
import { reportsPort } from "@/node/origin";

export default async function Home() {
  // tmux state is live; never prerender this page.
  await connection();
  const h = await headers();
  const login = h.get("tailscale-user-login");
  const picture = h.get("tailscale-user-profile-pic");
  // Only tailscale serve can set these: nothing else reaches the loopback
  // port, and the server refuses hosts that aren't the tailnet's.
  const viewer: Viewer = login
    ? {
        login,
        name: h.get("tailscale-user-name"),
        picture: picture?.startsWith("https://") ? picture : null,
      }
    : null;
  return (
    <ThunderVision
      initial={await fleet()}
      viewer={viewer}
      reportsPort={reportsPort()}
      release={process.env.TV_RELEASE || null}
    />
  );
}
