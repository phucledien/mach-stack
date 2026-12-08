import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readTemplate } from "./src/assets.mjs";
import { planProject } from "./src/generate.mjs";

const output = process.argv[2];
if (!output || process.argv.length !== 3 || existsSync(output)) throw new Error("Pass a new output directory");
const dir = resolve(output);
const entrypoint = fileURLToPath(new URL("./src/cli.mjs", import.meta.url));
// Validate the catalog and all file contributions through the real planner first.
planProject("build-check", "backend");
const ids = ["base", "backend"];
const manifests = ids.map((id) => `packages/create-mach/presets/${id}.json`);
const contributions = manifests.flatMap((manifest) => JSON.parse(readTemplate(manifest)).artifacts);
const sources = contributions.map(({path, source}) => source === "repository" ? path : source === "architect" ? "packages/mach-architect/src/check.mjs" : `examples/ecommerce/${path}`);
const inputs = [...new Set([...manifests, ...sources,
  "packages/create-mach/templates/package.json.txt", "packages/create-mach/templates/bun.lock.txt"])].sort();
const embedded = Object.fromEntries(inputs.map((path) => [path, readTemplate(path)]));
const bundle = await Bun.build({
  entrypoints: [entrypoint],
  target: "node",
  format: "esm",
  plugins: [{
    name: "embed-reviewed-create-assets",
    setup(build) {
      build.onResolve({filter: /^\.\/assets\.mjs$/}, () => ({path:"templates",namespace:"mach-assets"}));
      build.onLoad({filter: /^templates$/,namespace:"mach-assets"}, () => ({
        loader:"js",
        contents: `const assets = ${JSON.stringify(embedded)};
export function readTemplate(path) {
  if (!Object.hasOwn(assets, path)) throw new Error("Unknown embedded template: " + path);
  return assets[path];
}`,
      }));
    },
  }],
});
if (!bundle.success || bundle.outputs.length !== 1) throw new Error(bundle.logs.join("\n"));
mkdirSync(dir);
const cli = await bundle.outputs[0].text();
writeFileSync(join(dir, "cli.mjs"), `#!/usr/bin/env node\n${cli}`, {mode:0o755});
const pkg = {name:"@mach-stack/create-mach",version:"0.2.0",description:"Create a standalone Mạch backend",
  type:"module",license:"MIT",engines:{node:">=22.16.0"},bin:{"create-mach":"./cli.mjs"},
  files:["cli.mjs","LICENSE","README.md"]};
writeFileSync(join(dir, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);
writeFileSync(join(dir, "LICENSE"), readTemplate("LICENSE"));
writeFileSync(join(dir, "README.md"), "# Mach Create\n\nRun `create-mach my-backend --preset backend`. The generated project requires Bun 1.4.5 and Node 22 or newer.\n");
