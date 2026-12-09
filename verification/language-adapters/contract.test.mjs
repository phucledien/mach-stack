import assert from "node:assert/strict";
import { test } from "node:test";
import {
  validateAdapterManifest, selectAdapterPreset,
} from "../../packages/preset-sdk/src/language-adapter.mjs";
import ts from "../../languages/typescript/adapter/manifest.json" with { type: "json" };
import go from "../../languages/go/adapter/manifest.json" with { type: "json" };
import { planProject } from "../../packages/create-mach/src/generate.mjs";

const code = (expected) => ({ code: expected });

test("both built-in adapters use the same versioned contract without mutation", () => {
  for (const manifest of [ts, go]) {
    const before = structuredClone(manifest);
    assert.equal(validateAdapterManifest(manifest, manifest.id), manifest);
    assert.equal(selectAdapterPreset(manifest, manifest.id, "backend").id, "backend");
    assert.deepEqual(manifest, before);
  }
});

test("schema rejects unknown fields, versions, malformed IDs and commands", () => {
  for (const mutate of [
    (m) => { m.schemaVersion = 2; },
    (m) => { m.extra = true; },
    (m) => { m.id = "Go"; },
    (m) => { m.id = "go\n"; },
    (m) => { m.version = "latest"; },
    (m) => { m.toolchains[0].version = "^1.27"; },
    (m) => { m.toolchains[0].constraint = "any"; },
    (m) => { m.toolchains = []; },
    (m) => { m.presets[0].commands.build = "go build ./..."; },
    (m) => { m.presets[0].commands.build = []; },
    (m) => { m.presets[0].commands.build.push("bad\u0000arg"); },
    (m) => { delete m.presets[0].commands.test; },
    (m) => { m.presets[0].commands.deploy = ["go", "run"]; },
    (m) => { m.presets[0].generatedChecks = []; },
    (m) => { m.presets[0].generatedChecks.push("go-test"); },
    (m) => { m.presets[0].capabilities = ["x", "x"]; },
    (m) => { m.architecture.observer = "formal-proof"; },
  ]) {
    const invalid = structuredClone(go);
    mutate(invalid);
    assert.throws(() => validateAdapterManifest(invalid), code("ADAPTER_INVALID"));
  }
});

test("semantic checks reject duplicate identities, mismatches and undeclared tools", () => {
  const duplicateTool = structuredClone(go);
  duplicateTool.toolchains.push({ ...duplicateTool.toolchains[0], version: "2.0.0" });
  assert.throws(() => validateAdapterManifest(duplicateTool), code("ADAPTER_DUPLICATE_ID"));
  const duplicatePreset = structuredClone(go);
  duplicatePreset.presets.push({ ...duplicatePreset.presets[0], version: "2.0.0" });
  assert.throws(() => validateAdapterManifest(duplicatePreset), code("ADAPTER_DUPLICATE_ID"));
  assert.throws(() => validateAdapterManifest(go, "typescript"), code("ADAPTER_ID_MISMATCH"));
  const unknownTool = structuredClone(go);
  unknownTool.presets[0].commands.build = ["sh", "-c", "go build"];
  assert.throws(() => validateAdapterManifest(unknownTool), code("ADAPTER_UNKNOWN_TOOL"));
});

test("unsupported preset and capability selections fail closed", () => {
  assert.throws(() => selectAdapterPreset(go, "go", "worker"), code("ADAPTER_UNSUPPORTED_PRESET"));
  assert.throws(() => selectAdapterPreset(go, "go", "backend", ["postgres"]), code("ADAPTER_UNSUPPORTED_CAPABILITY"));
  for (const invalid of ["postgres", [null], ["x", "x"]])
    assert.throws(() => selectAdapterPreset(go, "go", "backend", invalid), code("ADAPTER_INVALID_SELECTION"));
  assert.throws(() => planProject("quote-api", "worker", "go"), code("ADAPTER_UNSUPPORTED_PRESET"));
  assert.throws(() => planProject("quote-api", "backend", "rust"), /Unsupported language/);
});

test("built-in manifests describe actual generated project checks and tools", () => {
  for (const manifest of [ts, go]) {
    const preset = selectAdapterPreset(manifest, manifest.id, "backend");
    const files = planProject("contract-check", "backend", manifest.id);
    const config = JSON.parse(files.get("mach.config.json"));
    assert.deepEqual(config.checks, preset.generatedChecks);
    assert.equal(config.presets.at(-1).version, preset.version);
    if (manifest.id === "go") {
      const gates = JSON.parse(files.get("mach.gates.json")).gates;
      assert.match(files.get("go.mod"), new RegExp("^go " + manifest.toolchains[0].version.replaceAll(".", "\\.") + "$", "m"));
      for (const name of ["build", "test"])
        assert.deepEqual(gates.find(({ id }) => id === "go-" + name).argv, preset.commands[name]);
      assert.equal(manifest.architecture.generatedCheck, false);
    } else {
      const pkg = JSON.parse(files.get("package.json"));
      assert.equal(pkg.packageManager, "bun@" + manifest.toolchains[0].version);
      assert.equal(pkg.engines.node, ">=" + manifest.toolchains[1].version.split(".")[0]);
      for (const [name, argv] of Object.entries(preset.commands)) {
        if (name !== "setup") assert.ok(Object.hasOwn(pkg.scripts, argv[2]));
      }
      assert.equal(manifest.architecture.generatedCheck, config.checks.includes("architecture"));
    }
  }
});
