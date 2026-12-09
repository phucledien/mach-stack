import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkSelfArchitecture } from "../../packages/mach-architect/src/self-check.ts";
import policy from "../../policies/self/tooling-v1.json" with { type: "json" };

test("real authored tooling inventory is completely classified and passes self-architecture", () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const report = checkSelfArchitecture(root, policy);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.files, Object.keys(policy.files).sort());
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
