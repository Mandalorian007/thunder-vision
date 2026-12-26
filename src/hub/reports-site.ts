import type { IncomingMessage, Server, ServerResponse } from "node:http";
import path from "node:path";
import { createGzip } from "node:zlib";
import { MAIN_PAGE, MAPS_PATH, REPORTS_DIR } from "../shared/reports";
import { ask, target } from "./devices";
import { PAGE_JS, THEME_CSS } from "./report-theme";
import { sendBody } from "../node/stream";

// Projects' status pages, on a port of their own. A page may run any script
// it likes, so it must not share an origin with the terminal: from here the
// hub's API and WebSocket refuse it, like any other site. Read only, and the
// device hands out nothing but files inside `.thunder-vision/` folders.

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  map: "application/json; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  md: "text/plain; charset=utf-8",
  log: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  wasm: "application/wasm",
  pdf: "application/pdf",
};

/** "on"/"off" from the page's tv-theme tag; otherwise only bare pages get it. */
function wantsTheme(html: string) {
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    if (!/\bname\s*=\s*["']?tv-theme\b/i.test(tag)) continue;
    return !/\bcontent\s*=\s*["']?off\b/i.test(tag);
  }
  return !(
    /<style\b/i.test(html) ||
    /<link\b[^>]*\bstylesheet\b/i.test(html) ||
    /<script\b[^>]*\bsrc\b[^>]*tailwind/i.test(html)
  );
}

/**
 * The page with the theme and the reload script first in its <head>, so its
 * own CSS comes later and wins. As latin1, which keeps every byte as it was.
 */
function dress(bytes: Buffer, tag: string) {
  const html = bytes.toString("latin1");
  const top =
    /^(?:\xef\xbb\xbf)?(?:\s|<!--[\s\S]*?-->|<!doctype\b[^>]*>|<html\b[^>]*>)*(?:<head\b[^>]*>)?/i.exec(
      html,
    )![0];
  const added =
    (wantsTheme(html)
      ? `<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/_tv/theme.css">`
      : "") +
    `<script src="/_tv/page.js" data-tag="${tag.replace(/[^\w-]/g, "")}"></script>`;
  return Buffer.from(top + added + html.slice(top.length), "latin1");
}

/** A page of our own, for when there is nothing to show. Reloads once there is. */
function notice(title: string, text: string) {
  return dress(
    Buffer.from(
      `<!doctype html><html lang="en"><head><title>${title}</title></head><body><h1>${title}</h1><p>${text}</p></body></html>`,
    ),
    "missing",
  );
}

/** /mini/~/repos/x/.thunder-vision/a.html → the device and the file's path. */
function parse(url: string) {
  let parts: string[];
  try {
    parts = url.split(/[?#]/)[0].split("/").slice(1).map(decodeURIComponent);
  } catch {
    return null;
  }
  if (parts.some((p) => /[/\0]/.test(p) || p === "..")) return null;
  const [device, ...rest] = parts;
  // A folder: its front page.
  if (rest.at(-1) === "") {
    rest[rest.length - 1] =
      rest.at(-2) === REPORTS_DIR ? MAIN_PAGE : "index.html";
  }
  if (!rest.length) return null;
  return {
    device,
    file: rest[0] === "~" ? rest.join("/") : `/${rest.join("/")}`,
  };
}

/**
 * What the map page loads. Only this is passed on: anything looser, and a
 * path with ".." in it could reach the rest of the device's API.
 */
const MAP_FILE =
  /^\/(player\.html|assets\/[\w-][\w.-]*|replays\.json|(replays\/[\w.-]+\/(wide|tall)\.json|live\/[\w-][\w.-]*))(\?.*)?$/;

/** For the app's shortcuts, and to say it loaded; there's no library to go back to. */
const MAP_HEAD = `<script src="/_tv/page.js"></script><style>#home { display: none !important; } body > header { column-gap: 0 !important; } @media (max-width: 759px) { body > header { grid-template-columns: 0 minmax(0, 1fr) !important; } }</style></head>`;

/**
 * /_map/mini/player.html → Holoscape's pages and data on that device. Here
 * and not on the hub's origin, since a page made elsewhere has no business
 * near the terminal.
 */
async function answerMap(req: IncomingMessage, res: ServerResponse) {
  const [, id, rest] = /^([^/?]+)(\/.*)$/.exec(
    req.url!.slice(MAPS_PATH.length),
  ) ?? [null, "", ""];
  const from = target(id);
  const fail = (status: number, text: string) =>
    res
      .writeHead(status, {
        "Content-Type": TYPES.txt,
        "Cache-Control": "no-store",
      })
      .end(text);
  if (!from || !MAP_FILE.test(rest)) return fail(404, "not found");
  // To an EventSource any error is final, so an outage is a feed that ends:
  // it asks again until the machine is back.
  const live = rest.startsWith("/live/");
  const later = () =>
    res
      .writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store",
      })
      .end("retry: 5000\n\n");

  // The time limit is for the answer to start; live work streams on.
  const gone = new AbortController();
  const limit = setTimeout(() => gone.abort(), 30_000);
  res.on("close", () => gone.abort());
  let reply: Response;
  try {
    reply = await ask(from, `/v1/maps${rest}`, {
      method: req.method,
      signal: gone.signal,
    });
  } catch {
    return live ? later() : fail(502, `${from.id} didn't answer`);
  } finally {
    clearTimeout(limit);
  }
  if (live && reply.status >= 500) return later();
  const type = reply.headers.get("content-type") ?? "application/octet-stream";
  const headers: Record<string, string> = {
    "Content-Type": type,
    // Asset names change with their content.
    "Cache-Control":
      reply.ok && rest.startsWith("/assets/")
        ? "private, max-age=31536000, immutable"
        : "no-store",
    Vary: "Accept-Encoding",
  };
  if (reply.ok && type === TYPES.html && req.method === "GET") {
    const html = await reply.text();
    res.writeHead(200, headers).end(html.replace("</head>", MAP_HEAD));
    return;
  }
  const zip =
    reply.body &&
    /javascript|json|css|text\/plain/.test(type) &&
    /\bgzip\b/.test(String(req.headers["accept-encoding"]));
  if (zip) headers["Content-Encoding"] = "gzip";
  res.writeHead(reply.status, headers);
  await sendBody(reply, res, zip ? [createGzip()] : []);
}

async function answer(req: IncomingMessage, res: ServerResponse) {
  const head = req.method === "HEAD";
  const send = (
    status: number,
    type: string,
    body: Buffer | string,
    extra: Record<string, string> = {},
  ) => {
    res.writeHead(status, {
      "Content-Type": type,
      "Cache-Control": "no-cache",
      ...extra,
    });
    res.end(head ? undefined : body);
  };
  if (req.method !== "GET" && !head) {
    return send(405, TYPES.txt, "read only");
  }
  if (req.url === "/_tv/theme.css") return send(200, TYPES.css, THEME_CSS);
  if (req.url === "/_tv/page.js") return send(200, TYPES.js, PAGE_JS);

  if (req.url?.startsWith(MAPS_PATH)) return answerMap(req, res);

  const wanted = parse(req.url ?? "/");
  const from = wanted && target(wanted.device);
  const nothing = () =>
    send(
      404,
      TYPES.html,
      notice(
        "Nothing here yet",
        "This page shows up by itself once the file exists.",
      ),
      { "Cache-Control": "no-store" },
    );
  if (!wanted || !from) return nothing();

  const type =
    TYPES[path.extname(wanted.file).slice(1).toLowerCase()] ??
    "application/octet-stream";
  const html = type === TYPES.html;
  const known = req.headers["if-none-match"];
  let reply: Response;
  let bytes: Buffer;
  try {
    reply = await ask(
      from,
      `/v1/reports?path=${encodeURIComponent(wanted.file)}`,
      {
        method: head ? "HEAD" : "GET",
        // Pages are always sent whole: what we add to them can change too.
        headers: known && !html ? { "If-None-Match": known } : {},
        timeoutMs: 30_000,
      },
    );
    bytes = Buffer.from(await reply.arrayBuffer());
  } catch {
    return send(
      502,
      TYPES.html,
      notice(
        "Machine offline",
        "The machine this page lives on didn't answer. It will load once it's back.",
      ),
      { "Cache-Control": "no-store" },
    );
  }
  const tag = reply.headers.get("etag") ?? "";
  if (reply.status === 304) {
    res.writeHead(304, { ETag: tag, "Cache-Control": "no-cache" }).end();
    return;
  }
  if (reply.status === 413) return send(413, TYPES.txt, "Over the 50 MB limit");
  if (!reply.ok) return nothing();
  if (html) {
    return send(200, type, head ? "" : dress(bytes, tag), {
      ETag: tag,
      "Cache-Control": "no-store",
    });
  }
  send(200, type, bytes, { ETag: tag });
}

export function serveReports(
  server: Server,
  opts: {
    hostname: string;
    port: number;
    /** The hub's own check: your tailnet only, and never another site. */
    rejectReason(req: IncomingMessage): string | null;
  },
) {
  server.on("request", (req, res) => {
    const reason = opts.rejectReason(req);
    if (reason) {
      res.writeHead(403).end(reason);
      return;
    }
    // Only the hub, the same host on another port, may show these in a frame.
    const host = new URL(
      `http://${req.headers["x-forwarded-host"] || req.headers.host}`,
    ).hostname;
    res.setHeader(
      "Content-Security-Policy",
      `frame-ancestors 'self' ${host}:*`,
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    // Addresses hold folder names; keep them from CDNs and linked sites.
    res.setHeader("Referrer-Policy", "same-origin");
    answer(req, res).catch((err) => {
      console.error("[thunder-vision] status page failed", err);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  // A taken port costs the Status and Map views, not the terminals.
  server.on("error", (err) => {
    console.error(
      `[thunder-vision] status pages are off, port ${opts.port}: ${err.message}`,
    );
  });
  server.listen(opts.port, opts.hostname, () => {
    console.log(`   status pages on http://${opts.hostname}:${opts.port}`);
  });
}
