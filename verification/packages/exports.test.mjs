import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as sdk from "@mach-stack/preset-sdk";
import * as verify from "@mach-stack/verify";
import * as spec from "@mach-stack/spec";
import * as create from "@mach-stack/create-mach";
import * as arch from "@mach-stack/architect/core";
import { checkArchitecture } from "@mach-stack/architect";
import { runGates } from "@mach-stack/verify/node";
import { planProject } from "@mach-stack/create-mach/node";

const require = createRequire(import.meta.url);

test("workspace public exports resolve in Node and preserve the legacy checker API", () => {
  assert.equal(typeof sdk.createLanguageRegistry, "function");
  assert.equal(typeof verify.normalizeManifest, "function");
  assert.equal(typeof spec.validateRequirementDocument, "function");
  assert.equal(typeof create.validatePaths, "function");
  assert.equal(typeof arch.createLayerEvaluator, "function");
  assert.equal(typeof checkArchitecture, "function");
  assert.equal(typeof runGates, "function");
  assert.equal(typeof planProject, "function");
  assert.ok(planProject("exports-check", "backend", "go").has("go.mod"));
});

test("package maps expose only reviewed exact paths", async () => {
  const expected = {
    "create-mach": { ".": "./src/index.ts", "./node": "./src/wiring.ts" },
    "mach-verify": { ".": "./src/index.ts", "./node": "./src/wiring.ts" },
    "mach-architect": { ".": "./src/check.mjs", "./core": "./src/index.ts" },
    "mach-spec": { ".": "./src/index.ts" },
    "preset-sdk": { ".": "./src/index.ts" },
  };
  for (const [directory, exports] of Object.entries(expected)) {
    const manifest = JSON.parse(readFileSync(new URL(`../../packages/${directory}/package.json`, import.meta.url), "utf8"));
    assert.deepEqual(manifest.exports, exports);
    assert.equal(manifest.private, true);
    for (const subpath of ["src/index.ts", "src/wiring.ts", "package.json"]) {
      const specifier = `${manifest.name}/${subpath}`;
      assert.throws(() => require.resolve(specifier), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
      await assert.rejects(import(specifier), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
    }
  }
});
