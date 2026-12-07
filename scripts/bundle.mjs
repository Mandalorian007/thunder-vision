// Compiles the two entry points to plain JavaScript, so a release starts with
// `node dist/server.cjs` and needs no TypeScript loader at run time. Packages
// stay external: node-pty is native, and Next has to be the installed one.
import { build } from "esbuild";

await build({
  entryPoints: { server: "server.ts", device: "device.ts" },
  outdir: "dist",
  outExtension: { ".js": ".cjs" },
  bundle: true,
  packages: "external",
  platform: "node",
  format: "cjs",
  target: "node22",
  sourcemap: true,
  logLevel: "warning",
});
