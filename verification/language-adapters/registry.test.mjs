import assert from "node:assert/strict";
import { test } from "node:test";
import go from "../../languages/go/adapter/manifest.json" with { type: "json" };
import ts from "../../languages/typescript/adapter/manifest.json" with { type: "json" };
import { builtInLanguages } from "../../packages/preset-sdk/src/built-in-languages.mjs";
import { createLanguageRegistry } from "../../packages/preset-sdk/src/language-registry.mjs";
import { planProject, templateInputs } from "../../packages/create-mach/src/generate.mjs";

const code = (expected) => ({ code: expected });
const registration = (manifest) => ({
  id: manifest.id,
  manifest: structuredClone(manifest),
  planner: {
    assets() { throw new Error("Registry must not call assets"); },
    plan() { throw new Error("Registry must not call plan"); },
  },
});

test("built-in registry selects the default and exact versions; inventory is stable", () => {
  assert.equal(builtInLanguages.defaultLanguage, "typescript");
  assert.deepEqual(builtInLanguages.list().map(({ manifest }) => manifest.id), ["go", "typescript"]);
  assert.equal(builtInLanguages.resolve({ preset: "backend" }).manifest.id, "typescript");
  assert.equal(builtInLanguages.resolve({
    language: "go", preset: "backend", adapterVersion: go.version,
  }).preset.version, "1.0.0");
  assert.throws(() => builtInLanguages.resolve({
    language: "go", preset: "backend", adapterVersion: "9.0.0",
  }), code("ADAPTER_VERSION_MISMATCH"));
});

test("registration order does not change resolution and an additional trusted language needs no registry edits", () => {
  const extra = structuredClone(go);
  extra.id = "fixture";
  const input = [registration(ts), registration(go), registration(extra)];
  const before = input.map(({ manifest }) => structuredClone(manifest));
  const a = createLanguageRegistry(input, "typescript");
  const b = createLanguageRegistry([...input].reverse(), "typescript");
  assert.deepEqual(a.list().map(({ manifest }) => manifest), b.list().map(({ manifest }) => manifest));
  assert.deepEqual(a.resolve({ language: "fixture", preset: "backend" }).manifest, extra);
  assert.deepEqual(input.map(({ manifest }) => manifest), before);
});

test("registry snapshots metadata and function bindings; returned records are immutable", () => {
  const original = registration(go);
  const registry = createLanguageRegistry([original], "go");
  const selected = registry.resolve({ preset: "backend" });
  const plan = original.planner.plan;
  original.manifest.version = "9.0.0";
  original.manifest.presets[0].commands.build.push("changed");
  original.planner.plan = () => null;
  assert.equal(selected.manifest.version, go.version);
  assert.deepEqual(selected.preset.commands.build, go.presets[0].commands.build);
  assert.equal(selected.planner.plan, plan);
  assert.throws(() => selected.preset.commands.build.push("changed"), TypeError);
  assert.throws(() => { selected.manifest.version = "9.0.0"; }, TypeError);
  assert.throws(() => { selected.planner.plan = () => null; }, TypeError);
  assert.throws(() => registry.list().pop(), TypeError);
});

test("catalog construction rejects malformed entries, duplicate languages and missing default", () => {
  for (const input of [null, [], Array(33).fill(registration(go))])
    assert.throws(() => createLanguageRegistry(input, "go"), code("ADAPTER_INVALID_CATALOG"));
  for (const entry of [null, {}, { ...registration(go), planner: {} }])
    assert.throws(() => createLanguageRegistry([entry], "go"), code("ADAPTER_INVALID_REGISTRATION"));
  const invalid = registration(go);
  invalid.manifest.schemaVersion = 2;
  assert.throws(() => createLanguageRegistry([registration(ts), invalid], "typescript"), code("ADAPTER_INVALID"));
  assert.throws(() => createLanguageRegistry([{ ...registration(go), id: "typescript" }], "typescript"), code("ADAPTER_ID_MISMATCH"));
  const duplicate = registration(go);
  duplicate.manifest.version = "2.0.0";
  assert.throws(() => createLanguageRegistry([registration(go), duplicate], "go"), code("ADAPTER_DUPLICATE_LANGUAGE"));
  assert.throws(() => createLanguageRegistry([registration(go)], "typescript"), code("ADAPTER_INVALID_DEFAULT"));
});

test("selection rejects unsupported language, preset and capabilities without invoking any planner", () => {
  const registry = createLanguageRegistry([registration(go)], "go");
  for (const language of ["rust", "Go", "constructor", "__proto__", null])
    assert.throws(() => registry.resolve({ language, preset: "backend" }), code("ADAPTER_UNSUPPORTED_LANGUAGE"));
  assert.throws(() => registry.resolve({ preset: "worker" }), code("ADAPTER_UNSUPPORTED_PRESET"));
  assert.throws(() => registry.resolve({ preset: "backend", capabilities: ["postgres"] }), code("ADAPTER_UNSUPPORTED_CAPABILITY"));
  assert.throws(() => registry.resolve({ preset: "backend", capabilities: ["x", "x"] }), code("ADAPTER_INVALID_SELECTION"));
});

test("Create enumerates the same registered planners and supports every declared preset", () => {
  const paths = templateInputs();
  assert.deepEqual(paths, [...new Set(paths)].sort());
  assert.ok(paths.includes("examples/go/backend/go.mod"));
  assert.ok(paths.includes("languages/typescript/templates/bun.lock.txt"));
  for (const { manifest } of builtInLanguages.list()) {
    for (const preset of manifest.presets) {
      const files = planProject("registry-check", preset.id, manifest.id);
      assert.deepEqual(JSON.parse(files.get("mach.config.json")).checks, preset.generatedChecks);
    }
  }
  assert.deepEqual(planProject("registry-check", "backend"), planProject("registry-check", "backend", "typescript"));
});
