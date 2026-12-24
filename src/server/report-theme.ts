// What the reports port adds to a status page: a look for plain HTML, and a
// small script. Kept as strings so the bundled server needs no asset files.

/**
 * In a layer, so any CSS of the page's own wins whatever its selectors.
 * Colors follow globals.css.
 */
export const THEME_CSS = `@layer tv-theme {
  :root {
    color-scheme: light dark;
    --tv-bg: light-dark(oklch(0.985 0.006 286), oklch(0.174 0.023 284));
    --tv-card: light-dark(#fff, oklch(0.228 0.038 283));
    --tv-text: light-dark(oklch(0.3 0.057 282), oklch(0.919 0.026 286));
    --tv-muted: light-dark(oklch(0.52 0.047 285), oklch(0.717 0.046 285));
    --tv-border: light-dark(oklch(0.9 0.022 286), oklch(0.326 0.06 283));
    --tv-accent: light-dark(oklch(0.52 0.18 288), oklch(0.74 0.15 290));
    --tv-ok: light-dark(oklch(0.48 0.12 150), oklch(0.8 0.15 152));
    --tv-warn: light-dark(oklch(0.52 0.12 70), oklch(0.85 0.14 88));
    --tv-bad: light-dark(oklch(0.52 0.19 20), oklch(0.75 0.15 18));
  }
  :root[data-tv-scheme="light"] { color-scheme: light; }
  :root[data-tv-scheme="dark"] { color-scheme: dark; }

  *, ::before, ::after { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; background: var(--tv-bg); }
  body {
    max-width: 56rem;
    margin: 0 auto;
    padding: 1.5rem max(1rem, env(safe-area-inset-right)) max(3rem, env(safe-area-inset-bottom)) max(1rem, env(safe-area-inset-left));
    color: var(--tv-text);
    font: 1rem/1.6 Inter, ui-sans-serif, system-ui, sans-serif;
    overflow-wrap: break-word;
  }
  h1, h2, h3, h4 { line-height: 1.25; text-wrap: balance; margin: 2em 0 0.5em; }
  h1 { font-size: 1.75rem; letter-spacing: -0.02em; margin-top: 0; }
  h2 { font-size: 1.25rem; letter-spacing: -0.01em; }
  h3 { font-size: 1.05rem; }
  h4 { font-size: 1rem; color: var(--tv-muted); }
  p, ul, ol, dl, pre, table, figure, blockquote, details, progress { margin: 0 0 1rem; }
  ul, ol { padding-left: 1.4rem; }
  li + li { margin-top: 0.25rem; }
  li::marker { color: var(--tv-muted); }
  a { color: var(--tv-accent); text-underline-offset: 0.15em; }
  hr { border: 0; border-top: 1px solid var(--tv-border); margin: 2rem 0; }
  small, figcaption, .muted { color: var(--tv-muted); font-size: 0.875rem; }
  img, svg, video, canvas { max-width: 100%; height: auto; }
  blockquote { padding-left: 1rem; border-left: 3px solid var(--tv-border); color: var(--tv-muted); }

  code, pre, kbd, samp { font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 0.875em; }
  code, kbd { padding: 0.1em 0.35em; border-radius: 0.3rem; background: color-mix(in oklab, var(--tv-muted) 16%, transparent); }
  pre { padding: 0.875rem 1rem; overflow-x: auto; border: 1px solid var(--tv-border); border-radius: 0.5rem; background: var(--tv-card); line-height: 1.5; }
  pre code { padding: 0; background: none; font-size: 1em; }

  /* A wide table scrolls by itself instead of pushing the page sideways. */
  table { display: block; width: fit-content; max-width: 100%; overflow-x: auto; border-collapse: collapse; font-size: 0.925rem; font-variant-numeric: tabular-nums; }
  th, td { padding: 0.5rem 1.25rem 0.5rem 0; text-align: left; vertical-align: top; border-bottom: 1px solid var(--tv-border); overflow-wrap: normal; }
  th { color: var(--tv-muted); font-size: 0.8125rem; font-weight: 600; }

  details { padding: 0.625rem 1rem; border: 1px solid var(--tv-border); border-radius: 0.5rem; background: var(--tv-card); }
  summary { cursor: pointer; font-weight: 600; }
  details[open] > summary { margin-bottom: 0.625rem; }
  details > :last-child:not(summary) { margin-bottom: 0.25rem; }

  progress { appearance: none; display: block; width: 100%; height: 0.5rem; overflow: hidden; border: 0; border-radius: 1rem; background: var(--tv-border); }
  progress::-webkit-progress-bar { background: var(--tv-border); }
  progress::-webkit-progress-value { border-radius: 1rem; background: var(--tv-accent); }
  progress::-moz-progress-bar { border-radius: 1rem; background: var(--tv-accent); }

  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(9rem, 100%), 1fr)); gap: 0.75rem; margin: 0 0 1rem; }
  .tile { padding: 0.75rem 1rem; border: 1px solid var(--tv-border); border-radius: 0.5rem; background: var(--tv-card); color: var(--tv-muted); font-size: 0.875rem; }
  .tile > b, .tile > strong { display: block; color: var(--tv-text); font-size: 1.5rem; line-height: 1.3; font-variant-numeric: tabular-nums; }

  .needs-you { margin: 0 0 1.5rem; padding: 0.875rem 1.125rem; border: 1px solid color-mix(in oklab, var(--tv-warn) 55%, transparent); border-radius: 0.5rem; background: color-mix(in oklab, var(--tv-warn) 10%, var(--tv-bg)); }
  .needs-you > :first-child { margin-top: 0; }
  .needs-you > :last-child { margin-bottom: 0; }
  .needs-you :is(h2, h3) { font-size: 1rem; color: var(--tv-warn); }

  .ok { color: var(--tv-ok); }
  .warn { color: var(--tv-warn); }
  .bad { color: var(--tv-bad); }
  .ok, .warn, .bad { font-weight: 600; }
  td > :is(.ok, .warn, .bad) { white-space: nowrap; }
}
`;

/**
 * In every page: reload when the file changes, wherever the page is open. In
 * the Status tab it also says which page is showing, passes on the app's
 * shortcuts (a frame with focus would swallow them), and sends links to other
 * sites to a new tab, since most refuse to open in a frame.
 */
export const PAGE_JS = `(function () {
  var seen = document.currentScript.dataset.tag;
  var host = window.parent !== window ? window.parent : null;
  var root = document.documentElement;

  function setScheme(s) {
    if (s === "light" || s === "dark") root.dataset.tvScheme = s;
  }
  try { setScheme(localStorage.getItem("tv:scheme")); } catch (e) {}

  // Only a status page has a tag; a map keeps itself up to date.
  if (seen !== undefined) setInterval(function () {
    if (document.hidden) return;
    fetch(location.href, { method: "HEAD", cache: "no-store" }).then(function (r) {
      // Gone or half-written is not news; wait for the next version.
      if (!r.ok) return;
      var tag = (r.headers.get("etag") || "").replace(/[^\\w-]/g, "");
      if (tag && tag !== seen) { seen = tag; location.reload(); }
    }).catch(function () {});
  }, 2000);

  // A map's live feed gives up for good when a restart answers it with an
  // error. One that had worked loads the page again once the server is back.
  if (seen === undefined && window.EventSource) {
    var Plain = window.EventSource;
    window.EventSource = class extends Plain {
      constructor(url, init) {
        super(url, init);
        var worked = false;
        this.addEventListener("open", function () { worked = true; });
        this.addEventListener("error", function () {
          if (!worked || this.readyState !== Plain.CLOSED) return;
          worked = false;
          setInterval(function () {
            fetch(location.href, { method: "HEAD", cache: "no-store" }).then(function (r) {
              if (r.ok) location.reload();
            }).catch(function () {});
          }, 3000);
        });
      }
    };
  }

  if (!host) return;
  host.postMessage({ tv: "at", path: location.pathname }, "*");
  window.addEventListener("message", function (e) {
    if (e.source !== host || !e.data || e.data.tv !== "scheme") return;
    setScheme(e.data.scheme);
    try { localStorage.setItem("tv:scheme", e.data.scheme); } catch (err) {}
  });
  window.addEventListener("keydown", function (e) {
    var palette = e.metaKey && !e.altKey && !e.ctrlKey && e.code === "KeyK";
    var jump = e.altKey && !e.metaKey && !e.ctrlKey && /^Digit[1-9]$/.test(e.code);
    if (!palette && !jump) return;
    e.preventDefault();
    e.stopPropagation();
    host.postMessage({ tv: "key", code: e.code }, "*");
  }, true);
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a || a.target || !/^https?:$/.test(a.protocol) || a.origin === location.origin) return;
    a.target = "_blank";
    a.rel = "noopener";
  });
})();
`;
