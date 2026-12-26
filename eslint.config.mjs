import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Who may import whom: see docs/development.md. One object for every zone, as
// a later one setting the same rule would replace it.
const only = (target, ...allowed) => ({
  target: `./${target}`,
  from: "./src",
  except: allowed.map((folder) => `./${folder}`),
  message: 'See "Who may import whom" in docs/development.md.',
});
const page = ["components", "lib", "shared"];
const feature = (name) =>
  only(`src/features/${name}`, `features/${name}`, ...page);

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{ts,tsx,mjs}"],
    rules: {
      "import/no-restricted-paths": [
        "error",
        {
          zones: [
            only("server.ts", "hub", "node", "shared"),
            only("device.ts", "device", "node", "shared"),
            only("scripts", "node/config.mjs"),
            only("src/shared", "shared"),
            only("src/node", "node", "shared"),
            only("src/hub", "hub", "node", "shared"),
            only("src/device", "device", "node", "shared"),
            only("src/app", "app", "hub", "node", "features", ...page),
            only("src/app/api", "app/api", "hub", "node", "shared"),
            only("src/features/shell", "features", ...page),
            ...["devices", "projects", "terminal", "views"].map(feature),
            only("src/components", ...page),
            only("src/lib", "lib", "shared"),
          ],
        },
      ],
    },
  },
  {
    // Runs in the browser and in both processes, so it needs nothing.
    files: ["src/shared/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [{ regex: "^(?!\\.\\.?/)", message: "No packages here." }],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "dist/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
