import os from "node:os";
import path from "node:path";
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
} from "../shared/devices";
import type { DeviceReply } from "../shared/devices";
import { DATA_DIR, readJson, writeJson } from "../node/data";
import { paired } from "./paired";
import { deviceSecret } from "../node/secret";

// The hub's side: which devices there are, and how to ask one something.
// The hub holds no tmux state of its own; even this machine's sessions come
// from the device running beside it, the same way a laptop's do.

type Target = {
  id: string;
  url: string;
  local: boolean;
  /** What it takes to be let in. */
  secret: string;
  /** Added from the page (pairing.ts), not in the config file. */
  paired?: boolean;
};

/**
 * This machine's device first, then TV_DEVICES: "laptop=https://…:7710",
 * comma-separated, which share this machine's secret; then the paired ones,
 * each with its own. Read on each call, so a new one is there at once.
 */
export function targets(): Target[] {
  const local: Target = {
    id: toDeviceId(process.env.TV_DEVICE_NAME || os.hostname().split(".")[0]),
    url: `http://127.0.0.1:${Number(process.env.TV_DEVICE_PORT || 7710)}`,
    local: true,
    secret: deviceSecret(),
  };
  const others = (process.env.TV_DEVICES ?? "")
    .split(",")
    .map((entry) => /^\s*([^=\s]+)\s*=\s*(https?:\/\/\S+?)\/*\s*$/.exec(entry))
    .flatMap((m) =>
      m
        ? [
            {
              id: toDeviceId(m[1]),
              url: m[2],
              local: false,
              secret: local.secret,
            },
          ]
        : [],
    )
    .concat(paired().map((p) => ({ ...p, local: false, paired: true })));
  return [local, ...others].filter(
    (t, i, all) => all.findIndex((o) => o.id === t.id) === i,
  );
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
      Authorization: `Bearer ${t.secret}`,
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

type LastSeen = {
  at: number;
  laptop: boolean;
  release: string | null;
  projects: Project[];
};
type Known = {
  /** The ones that didn't answer, and when to ask again. */
  missed: Map<string, { until: number; device: Device }>;
  /** What each last answered, for when it's offline. */
  lastSeen: Map<string, LastSeen>;
};
// Written when a device goes away, so a restart of the hub meanwhile doesn't
// lose its projects or how long it has been gone.
const SEEN_FILE = path.join(
  /*turbopackIgnore: true*/ DATA_DIR,
  "devices-seen.json",
);
// On globalThis: each API route may be bundled with its own copy of this file,
// and one that renames or removes a device has to reach what the others know.
const known = ((globalThis as { __tvDevices?: Known }).__tvDevices ??= {
  missed: new Map(),
  lastSeen: new Map(
    Object.entries(readJson<Record<string, LastSeen>>(SEEN_FILE) ?? {}),
  ),
});
const { missed, lastSeen } = known;
const saveSeen = () => {
  try {
    writeJson(SEEN_FILE, Object.fromEntries(lastSeen), 0o600);
  } catch (err) {
    console.error("[thunder-vision] couldn't save what devices said", err);
  }
};

/** Drops what is known about a device that was removed, renamed or re-added. */
export function forget(id: string) {
  missed.delete(id);
  if (lastSeen.delete(id)) saveSeen();
}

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
  const out = (problem: string, said?: DeviceReply) => {
    const last = lastSeen.get(t.id);
    const device: Device = {
      id: t.id,
      local: t.local,
      laptop: said?.laptop ?? last?.laptop ?? !t.local,
      online: false,
      problem,
      seenAt: last?.at ?? null,
      release: said?.release ?? last?.release ?? null,
      canUpdate: !!said?.canUpdate,
      paired: !!t.paired,
    };
    if (last && !missed.has(t.id)) saveSeen();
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
      seen,
    );
  }
  missed.delete(t.id);
  const projects = seen.projects.map((p) => ({
    ...p,
    device: t.id,
    online: true,
    id: projectId(t.id, p.dir),
  }));
  const release = seen.release ?? null;
  lastSeen.set(t.id, {
    at: Date.now(),
    laptop: seen.laptop,
    release,
    projects,
  });
  return {
    device: {
      id: t.id,
      local: t.local,
      laptop: seen.laptop,
      online: true,
      problem: null,
      seenAt: null,
      release,
      canUpdate: !!seen.canUpdate,
      paired: !!t.paired,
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
