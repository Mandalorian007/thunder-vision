import os from "node:os";
import {
  bySidebarOrder,
  type Device,
  DEVICE_PROTOCOL,
  type Fleet,
  type Session,
  type Project,
  projectId,
  sessionId,
  toDeviceId,
} from "../lib/devices";
import type { DeviceReply } from "./device-api";
import { deviceSecret } from "./secret";

// The hub's side: which devices there are, and how to ask one something.
// The hub holds no tmux state of its own; even this machine's sessions come
// from the device running beside it, the same way a laptop's do.

type Target = { id: string; url: string; local: boolean };

/**
 * This machine's device first, then TV_DEVICES: "laptop=https://…:7710",
 * comma-separated. Read on each call, so tests and restarts agree.
 */
export function targets(): Target[] {
  const local: Target = {
    id: toDeviceId(process.env.TV_DEVICE_NAME || os.hostname().split(".")[0]),
    url: `http://127.0.0.1:${Number(process.env.TV_DEVICE_PORT || 7710)}`,
    local: true,
  };
  const others = (process.env.TV_DEVICES ?? "")
    .split(",")
    .map((entry) => /^\s*([^=\s]+)\s*=\s*(https?:\/\/\S+?)\/*\s*$/.exec(entry))
    .flatMap((m) =>
      m ? [{ id: toDeviceId(m[1]), url: m[2], local: false }] : [],
    )
    .filter(
      (t, i, all) =>
        t.id !== local.id && all.findIndex((o) => o.id === t.id) === i,
    );
  return [local, ...others];
}

export function target(id: unknown) {
  return targets().find((t) => t.id === id) ?? null;
}

type Ask = {
  method?: string;
  /** Sent as JSON. */
  json?: unknown;
  /** Sent as is (an upload), with these headers. */
  body?: Uint8Array<ArrayBuffer>;
  headers?: Record<string, string>;
  timeoutMs?: number;
  /** Instead of a time limit, for a reply that goes on for as long as it's read. */
  signal?: AbortSignal;
};

/** One call to a device. Rejects when it can't be reached in time. */
export function ask(t: Target, path: string, opts: Ask = {}) {
  return fetch(t.url + path, {
    method: opts.method ?? "GET",
    headers: {
      Authorization: `Bearer ${deviceSecret()}`,
      ...(opts.json !== undefined && { "Content-Type": "application/json" }),
      ...opts.headers,
    },
    body: opts.json !== undefined ? JSON.stringify(opts.json) : opts.body,
    cache: "no-store",
    signal: opts.signal ?? AbortSignal.timeout(opts.timeoutMs ?? 10_000),
  });
}

/** Where the hub's terminal relay connects for a session on this device. */
export function ptyUrl(t: Target, params: URLSearchParams) {
  return `${t.url.replace(/^http/, "ws")}/v1/pty?${params}`;
}

// A sleeping laptop shouldn't slow the page's 2s poll by its timeout: after a
// miss it is reported as last seen, and tried again in the background.
const RETRY_MS = 10_000;
const POLL_TIMEOUT_MS = 2500;
const missed = new Map<string, { until: number; device: Device }>();
/** What each device last answered, for when it's offline. */
const lastSeen = new Map<string, { laptop: boolean; projects: Project[] }>();

type Seen = { device: Device; projects: Project[]; sessions: Session[] };

/** A device that is out: its projects are still there, out of reach. */
const away = (device: Device): Seen => ({
  device,
  projects: (lastSeen.get(device.id)?.projects ?? []).map((p) => ({
    ...p,
    online: false,
    crew: [],
  })),
  sessions: [],
});

async function probe(t: Target): Promise<Seen> {
  const out = (problem: string) => {
    const device: Device = {
      id: t.id,
      local: t.local,
      laptop: lastSeen.get(t.id)?.laptop ?? !t.local,
      online: false,
      problem,
    };
    missed.set(t.id, { until: Date.now() + RETRY_MS, device });
    return away(device);
  };
  let res: Response;
  try {
    res = await ask(t, "/v1/fleet", { timeoutMs: POLL_TIMEOUT_MS });
  } catch {
    return out(t.local ? "not running" : "offline");
  }
  if (res.status === 403) return out("refused the hub: check its secret");
  if (res.status === 404) return out("needs an update");
  if (!res.ok) return out(`error ${res.status}`);
  const seen = (await res.json()) as DeviceReply;
  if (seen.protocol !== DEVICE_PROTOCOL) {
    return out(
      seen.protocol < DEVICE_PROTOCOL
        ? "needs an update"
        : "is newer than this hub",
    );
  }
  missed.delete(t.id);
  const projects = seen.projects.map((p) => ({
    ...p,
    device: t.id,
    online: true,
    id: projectId(t.id, p.dir),
  }));
  lastSeen.set(t.id, { laptop: seen.laptop, projects });
  return {
    device: {
      id: t.id,
      local: t.local,
      laptop: seen.laptop,
      online: true,
      problem: null,
    },
    projects,
    sessions: seen.sessions.map((s) => ({
      ...s,
      device: t.id,
      id: sessionId(t.id, s.name),
      project: projectId(t.id, s.dir),
    })),
  };
}

const probing = new Set<string>();

function look(t: Target): ReturnType<typeof probe> {
  const miss = missed.get(t.id);
  // This machine's own device answers at once or not at all; just ask.
  if (!miss || t.local) return probe(t);
  if (miss.until <= Date.now() && !probing.has(t.id)) {
    probing.add(t.id);
    // A hit clears the miss, so the next poll asks it properly.
    void probe(t).finally(() => probing.delete(t.id));
  }
  return Promise.resolve(away(miss.device));
}

/** Every device, its projects, and the sessions on the ones that answered. */
export async function fleet(): Promise<Fleet> {
  const seen = await Promise.all(targets().map(look));
  return {
    devices: seen.map((s) => s.device),
    projects: seen.flatMap((s) => s.projects),
    // Places are numbered across devices, so one sort interleaves them.
    sessions: seen.flatMap((s) => s.sessions).sort(bySidebarOrder),
  };
}
