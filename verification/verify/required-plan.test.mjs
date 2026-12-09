import assert from "node:assert/strict";
import { test } from "node:test";
import { requiredVerificationPlan, checkRequiredVerificationPlan, builtInLanguages, planProject } from "@mach-stack/create-mach/node";
import { createLanguageRegistry, resolveRequiredVerificationPlan } from "@mach-stack/preset-sdk";
import { normalizeManifest } from "@mach-stack/verify";

const ts = { preset: "backend", language: "typescript" };
const go = { preset: "backend", language: "go" };

test("VERIFY-010: independently resolved gates match generated checks and Verify v1 manifests", () => {
  const plan = requiredVerificationPlan(ts);
  assert.deepEqual(plan.manifest.gates.map(g => g.id), ["architecture", "lint", "typecheck-tsc", "test", "test-node"]);
  assert.deepEqual(plan.manifest.gates.map(g => g.argv), [
    ["bun", "run", "architecture"], ["bun", "run", "lint"],
    ["bun", "run", "typecheck:tsc"], ["bun", "run", "test"], ["bun", "run", "test:node"],
  ]);
  const files = planProject("required-plan", "backend");
  const scripts = JSON.parse(files.get("package.json")).scripts;
  const checks = JSON.parse(files.get("mach.config.json")).checks;
  assert.deepEqual(plan.manifest.gates.map(g => g.argv[2]), checks);
  for (const check of checks) assert.ok(Object.hasOwn(scripts, check));
  assert.deepEqual(requiredVerificationPlan({ preset: "backend" }), plan);
  const goPlan = requiredVerificationPlan(go);
  const generated = JSON.parse(planProject("required-plan", "backend", "go").get("mach.gates.json"));
  assert.deepEqual(goPlan.manifest, generated);
  for (const value of [plan, goPlan]) {
    assert.deepEqual(normalizeManifest(value.manifest), value.manifest);
    assert.deepEqual(checkRequiredVerificationPlan({ preset: "backend", language: value.language }, JSON.parse(JSON.stringify(value))), value);
    for (const item of [value, value.preset, value.capabilities, value.manifest, value.manifest.gates, ...value.manifest.gates, ...value.manifest.gates.map(g => g.argv)])
      assert.ok(Object.isFrozen(item));
  }
});

test("VERIFY-010: deletion, substitution, reordering and identity tampering fail before execution", () => {
  const original = requiredVerificationPlan(ts);
  const mutations = [
    p => p.manifest.gates.shift(),
    p => p.manifest.gates.push({ ...p.manifest.gates[0] }),
    p => p.manifest.gates.reverse(),
    p => { p.manifest.gates[0].argv = ["bun", "run", "demo"]; },
    p => { p.manifest.gates[0].argv = ["sh", "-c", "exit 0"]; },
    p => { p.manifest.gates[0].cwd = "../"; },
    p => { p.manifest.gates[0].timeoutMs = 1; },
    p => { p.manifest.gates[0].id = "ignored"; },
    p => { p.manifest.gates[0].shell = true; },
    p => { p.manifest.version = 2; },
    p => { p.schemaVersion = 2; },
    p => { p.adapterVersion = "9.0.0"; },
    p => { p.preset.version = "9.0.0"; },
    p => { p.capabilities = ["postgres"]; },
    p => { p.profile = "minimal"; },
  ];
  for (const mutate of mutations) {
    const candidate = structuredClone(original);
    mutate(candidate);
    assert.throws(() => checkRequiredVerificationPlan(ts, candidate), { code: "REQUIRED_PLAN_MISMATCH" });
  }
  assert.throws(() => checkRequiredVerificationPlan(ts, requiredVerificationPlan(go)), { code: "REQUIRED_PLAN_MISMATCH" });
  assert.deepEqual(checkRequiredVerificationPlan(ts, Object.fromEntries(Object.entries(original).reverse())), original);
});

test("VERIFY-010: unsupported selections cannot choose an arbitrary list or capability set", () => {
  for (const selection of [null, {}, { ...ts, gates: [] }, { ...ts, profile: "minimal" }, { ...ts, language: "rust" }, { ...ts, preset: "worker" }, { ...ts, adapterVersion: "9.0.0" }, { ...ts, capabilities: ["postgres"] }])
    assert.throws(() => requiredVerificationPlan(selection));
});

test("VERIFY-010: missing, ambiguous, incomplete and malformed trusted recipes fail closed", () => {
  const policy = {
    language: "go", adapterVersion: "0.1.0", preset: { id: "backend", version: "1.0.0" }, capabilities: [],
    gates: [
      { check: "go-build", id: "go-build", argv: ["go", "build", "-buildvcs=false", "./..."] },
      { check: "go-test", id: "go-test", argv: ["go", "test", "-buildvcs=false", "./..."] },
    ],
  };
  const resolve = policies => resolveRequiredVerificationPlan(builtInLanguages, policies, go);
  assert.deepEqual(resolve([policy]), requiredVerificationPlan(go));
  for (const policies of [
    [], [policy, policy], [{ ...policy, adapterVersion: "2.0.0" }],
    [{ ...policy, gates: policy.gates.slice(1) }],
    [{ ...policy, gates: [...policy.gates].reverse() }],
    [{ ...policy, gates: [policy.gates[0], { ...policy.gates[1], id: "go-build" }] }],
    [{ ...policy, gates: [policy.gates[0], { ...policy.gates[1], argv: ["sh", "-c", "true"] }] }],
  ]) assert.throws(() => resolve(policies), { code: "REQUIRED_PLAN_INVALID" });

  const registered = builtInLanguages.list().find(a => a.manifest.id === "go");
  const manifest = structuredClone(registered.manifest);
  manifest.presets[0].capabilities = ["new-capability"];
  const registry = createLanguageRegistry([{ id: "go", manifest, planner: registered.planner }], "go");
  assert.throws(() => resolveRequiredVerificationPlan(registry, [policy], { ...go, capabilities: ["new-capability"] }), { code: "REQUIRED_PLAN_INVALID" });
});
