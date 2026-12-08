import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { composePresets } from "../../packages/preset-sdk/src/compose.mjs";

const load = (id) => JSON.parse(readFileSync(new URL(`../../packages/create-mach/presets/${id}.json`, import.meta.url)));
const base = load("base");
const backend = load("backend");
const root = [{id:"backend",version:"1.0.0"}];
const toolchain = {bun:"1.4.5",nodeMajor:22};

test("full preset composition is deterministic and required checks cannot be removed by an application preset", () => {
  const a = composePresets([base, backend], root, toolchain);
  const b = composePresets([{...backend, artifacts:[...backend.artifacts].reverse()}, base], root, toolchain);
  assert.deepEqual(a, b);
  assert.deepEqual(a.checks, ["architecture","lint","typecheck:tsc","test","test:node"]);
  assert.ok(a.artifacts.some(({path}) => path === "LICENSE"));
  assert.ok(a.artifacts.some(({path}) => path === "src/app/entrypoints/cli.ts"));
});

test("manifest fields and contributions fail closed", () => {
  for (const bad of [{...backend, compatibility:undefined}, {...backend, checks:["echo unsafe"]},
    {...backend, artifacts:[{source:"url",path:"a"}]}, {...backend, executable:true},
    {...backend, id:"backend\n"}, {...backend, artifacts:Array(257).fill({source:"ecommerce",path:"z"})}]) {
    assert.throws(() => composePresets([base, bad], root, toolchain), {code:"MANIFEST_INVALID"});
  }
});

test("composition rejects case collisions, missing base, and incompatible toolchains", () => {
  assert.throws(() => composePresets([base, {...backend, artifacts:[{source:"ecommerce",path:"license"}]}],root,toolchain), {code:"ARTIFACT_CONFLICT"});
  assert.throws(() => composePresets([{...backend,dependencies:[]}],root,toolchain), {code:"MANIFEST_COMPOSITION"});
  assert.throws(() => composePresets([base,backend],root,{...toolchain,bun:"1.3.1"}), {code:"TOOLCHAIN_MISMATCH"});
  assert.throws(() => composePresets([base,backend],root,{...toolchain,nodeMajor:20}), {code:"TOOLCHAIN_MISMATCH"});
  assert.throws(() => composePresets(Array(65).fill(base),root,toolchain), {code:"CATALOG_LIMIT"});
});
