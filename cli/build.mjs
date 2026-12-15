// Bundle the CLI into a single dist/fontmemo.mjs with esbuild.
// @napi-rs/canvas stays external: it is a native module and must be
// loaded from node_modules at runtime.
import { build } from "esbuild";
import { chmodSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (rel) => fileURLToPath(new URL(rel, import.meta.url));

await build({
  entryPoints: [here("./src/fontmemo.ts")],
  outfile: here("./dist/fontmemo.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node18",
  external: ["@napi-rs/canvas"],
  banner: { js: "#!/usr/bin/env node" },
  logLevel: "info",
});
chmodSync(here("./dist/fontmemo.mjs"), 0o755);
console.log("built dist/fontmemo.mjs");
