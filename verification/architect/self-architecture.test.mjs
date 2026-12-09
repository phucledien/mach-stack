import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkSelfArchitecture } from "../../packages/mach-architect/src/adapters/node/self-check.ts";
import policy from "../../policies/self/tooling-v1.json" with { type: "json" };

test("real authored tooling inventory is completely classified and passes self-architecture", () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const report = checkSelfArchitecture(root, policy);
  assert.deepEqual(report.errors, []);
  for (const file of Object.keys(policy.files)) assert.ok(report.files.includes(file), file);
  assert.ok(report.files.includes("packages/mach-verify/src/domain/gate-manifest.ts"));
  assert.ok(report.files.includes("packages/mach-verify/src/index.ts"));
  assert.ok(report.files.includes("packages/mach-verify/src/wiring.ts"));
  for (const file of ["packages/create-mach/src/index.ts", "packages/create-mach/src/wiring.ts", "packages/preset-sdk/src/index.ts"]) assert.ok(report.files.includes(file), file);
  const sdk = "packages/preset-sdk/src/";
  assert.ok(report.edges.some(({ from, to }) => from === "languages/typescript/adapter/create.ts" && to === sdk + "index.ts"));
  assert.ok(report.edges.every(({ from, to }) => !from.startsWith(sdk) || to.startsWith(sdk)), "SDK must not depend on concrete planners or another package");
  assert.ok(report.edges.every(({ from, to }) => from.startsWith(sdk) || !to.startsWith(sdk) || to === sdk + "index.ts"), "SDK cross-package imports must target its public API");
  const arch = "packages/mach-architect/src/";
  assert.ok(report.files.includes(arch + "index.ts"));
  assert.ok(report.files.includes("packages/mach-spec/src/index.ts"));
  assert.ok(report.edges.every(({ from, to }) => from.startsWith(arch) || !to.startsWith(arch) || to === arch + "index.ts"), "Architect cross-package access must use the pure facade");
  assert.ok(report.edges.every(({ from, to }) => !from.startsWith(arch + "domain/") || to.startsWith(arch + "domain/")), "Architect domain must remain independent of observers");
  assert.ok(report.edges.length > 0);
});

const a = "packages/alpha/src/core.ts";
const b = "packages/alpha/src/native.ts";
const c = "packages/beta/src/core.ts";
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "mach-self-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const add = (file, content) => {
    const dest = join(root, file);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, content);
  };
  mkdirSync(join(root, "languages"));
  add("tsconfig.presets.json", JSON.stringify({ compilerOptions: { module: "NodeNext", moduleResolution: "NodeNext", allowImportingTsExtensions: true, noEmit: true }, include: ["packages/**/*.ts"] }));
  add("package.json", '{"type":"module"}');
  add(a, "export const value = 1;");
  add(b, 'import { value } from "./core.ts"; export const result = value;');
  add(c, "export const other = 2;");
  const config = { version: 1, files: { [a]: { role: "core", external: [] }, [b]: { role: "native", external: ["node:fs"] }, [c]: { role: "core", external: [] } }, crossImports: [] };
  return { add, config, check: () => checkSelfArchitecture(root, config) };
}

test("native-to-core works; inverse dependency and cross-package private access fail", (t) => {
  const f = fixture(t);
  assert.deepEqual(f.check().errors, []);
  f.add(a, 'import "./native.ts"; import "../../beta/src/core.ts";');
  const report = f.check();
  assert.ok(report.errors.some((message) => message.includes("forbidden tooling dependency") && message.includes(b)));
  assert.ok(report.errors.some((message) => message.includes("forbidden tooling dependency") && message.includes(c)));
  assert.ok(report.diagnostics.some(({ code }) => code === "ARCH-006"));
});

test("core native API, computed import and clock use fail without baseline", (t) => {
  const f = fixture(t);
  f.add(a, 'import "node:fs"; const x = "./native.ts"; void import(x); export const value = Date.now();');
  const codes = f.check().diagnostics.map(({ code }) => code);
  for (const code of ["ARCH-002", "ARCH-004", "ARCH-005"]) assert.ok(codes.includes(code), code);
  f.config.files[a].external.push("node:fs");
  assert.throws(f.check, /core external import/);
});

test("unknown and stale source inventory and non-wrapper JS fail closed", (t) => {
  const f = fixture(t);
  f.add("packages/alpha/src/new.ts", "export {};");
  assert.ok(f.check().diagnostics.some(({ code }) => code === "ARCH-007"));
  f.config.files["packages/alpha/src/missing.ts"] = { role: "core", external: [] };
  assert.throws(f.check, /Stale tooling policy file/);
  delete f.config.files["packages/alpha/src/missing.ts"];
  f.add("packages/alpha/src/compat.mjs", 'export { value } from "./core.ts";');
  assert.ok(f.check().diagnostics.some(({ code }) => code === "ARCH-007"));
  f.add("packages/alpha/src/compat.mjs", 'import "./core.ts"; console.log("bypass");');
  assert.throws(f.check, /Non-wrapper JavaScript/);
});

test("reviewed cross-package core edge is explicit; invalid role edge cannot be approved", (t) => {
  const f = fixture(t);
  f.add(a, 'import "../../beta/src/core.ts"; export const value = 1;');
  f.config.crossImports.push({ from: a, to: c });
  assert.deepEqual(f.check().errors, []);
  f.config.files[c].role = "native";
  assert.throws(f.check, /invalid cross import/);
});

test("builtin classification does not depend on installed Node declarations", (t) => {
  const f = fixture(t);
  f.add(b, 'import "node:fs"; export const result = 1;');
  assert.deepEqual(f.check().errors, []);
  f.add(a, 'import "node:fs"; import "fs"; import "./missing.ts";');
  const diagnostics = f.check().diagnostics;
  assert.deepEqual(diagnostics.map(({ code }) => code), ["ARCH-002", "ARCH-002", "ARCH-003"]);
  f.config.files[b].external.push("node:imaginary-mach-module");
  f.add(b, 'import "node:imaginary-mach-module";');
  assert.ok(f.check().diagnostics.some(({ code }) => code === "ARCH-003"));
});

test("structured packages classify new files automatically but enforce inward dependencies and public facades", (t) => {
  const f = fixture(t);
  delete f.config.files[a];
  delete f.config.files[b];
  // Start with the old fixture package intact; add a separate structured package.
  f.config.files[a] = { role: "core", external: [] };
  f.config.files[b] = { role: "native", external: ["node:fs"] };
  f.config.structured = ["packages/gamma"];
  const domain = "packages/gamma/src/domain/model.ts";
  const operation = "packages/gamma/src/operations/run.ts";
  const adapter = "packages/gamma/src/adapters/node/store.ts";
  const api = "packages/gamma/src/index.ts";
  f.add(domain, "export const model = 1;");
  f.add(operation, 'import { model } from "../domain/model.ts"; export const run = model;');
  f.add(adapter, 'import { run } from "../../operations/run.ts"; export const store = run;');
  f.add(api, 'export { model } from "./domain/model.ts";');
  f.add(c, 'import { model } from "../../gamma/src/index.ts"; export const other = model;');
  f.config.crossImports.push({ from: c, to: api });
  assert.deepEqual(f.check().errors, []);
  f.add(domain, 'import "../operations/run.ts"; export const model = 1;');
  assert.ok(f.check().diagnostics.some(({ code }) => code === "ARCH-001"));
  f.add(domain, "export const model = 1;");
  f.add(c, 'import "../../gamma/src/domain/model.ts";');
  assert.ok(f.check().diagnostics.some(({ code }) => code === "ARCH-001"));
  f.config.crossImports.push({ from: c, to: domain });
  assert.throws(f.check, /invalid cross import/);
});

test("structured roles cannot be overridden and native imports are still explicitly reviewed", (t) => {
  const f = fixture(t);
  f.config.structured = ["packages/gamma"];
  const domain = "packages/gamma/src/domain/model.ts";
  const adapter = "packages/gamma/src/adapters/node/store.ts";
  f.add(domain, "export const model = 1;");
  f.add(adapter, 'import "node:fs";');
  assert.ok(f.check().diagnostics.some(({ code }) => code === "ARCH-002"));
  f.config.files[adapter] = { role: "native", external: ["node:fs"] };
  assert.deepEqual(f.check().errors, []);
  f.config.files[domain] = { role: "native", external: ["node:fs"] };
  assert.throws(f.check, /role conflicts with structured zone/);
});

test("additional CLI entrypoints cannot be imported by core or wiring", (t) => {
  const f = fixture(t);
  f.config.structured = ["packages/gamma"];
  const domain = "packages/gamma/src/domain/model.ts";
  const api = "packages/gamma/src/index.ts";
  const cli = "packages/gamma/src/entrypoints/go.ts";
  const wiring = "packages/gamma/src/wiring.ts";
  f.add(domain, "export const model = 1;");
  f.add(api, 'export { model } from "./domain/model.ts";');
  f.add(cli, 'import { model } from "../index.ts"; export const output = model;');
  f.add(wiring, 'export { model } from "./index.ts";');
  assert.deepEqual(f.check().errors, []);
  f.add(wiring, 'import "./entrypoints/go.ts";');
  assert.ok(f.check().diagnostics.some(({ code }) => code === "ARCH-001"));
  f.config.files[cli] = { role: "core", external: [] };
  assert.throws(f.check, /role conflicts with structured zone/);
});
