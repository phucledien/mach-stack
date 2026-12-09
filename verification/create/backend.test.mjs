import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { planProject, validatePaths } from "../../packages/create-mach/src/generate.mjs";

const cli = fileURLToPath(new URL("../../packages/create-mach/src/cli.mjs", import.meta.url));
const run = (cwd, executable, args) => spawnSync(executable, args, {cwd, encoding:"utf8", timeout:120000});
const invokes = (cwd, name, preset = "backend") => run(cwd, process.execPath, ["--experimental-strip-types", cli, name, "--preset", preset]);
function ok(result) {
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stdout + "\n" + result.stderr);
}
function sandbox(t) {
  const root = mkdtempSync(join(tmpdir(), "mach-create-"));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  return root;
}
const digest = (data) => createHash("sha256").update(data).digest("hex");

test("portable output paths reject escape, duplicate, and file/directory collisions", () => {
  for (const paths of [
    ["../x"], ["/tmp/x"], ["dir\\x"], ["C:/x"], ["dir/../x"],
    ["foo", "foo"], ["foo", "foo/a"], ["FOO/a", "foo/b"], ["con.txt"],
  ]) assert.throws(() => validatePaths(paths));
  assert.doesNotThrow(() => validatePaths(["foo/a", "foo/b", ".gitignore"]));
});

test("rejects an invalid name or preset without writing anything", (t) => {
  const root = sandbox(t);
  for (const name of ["../elsewhere", "Upper", "bad name", "aux", "valid\n"]) {
    assert.equal(invokes(root, name).status, 1, name);
  }
  assert.equal(invokes(root, "my-app", "unknown").status, 1);
  assert.deepEqual(readdirSync(root), []);
});

test("never overwrites an existing destination or follows a destination symlink", (t) => {
  const root = sandbox(t);
  const existing = join(root, "existing");
  mkdirSync(existing);
  writeFileSync(join(existing, "README.md"), "untouched");
  symlinkSync(existing, join(root, "linked"), "dir");
  assert.equal(invokes(root, "existing").status, 1);
  assert.equal(invokes(root, "linked").status, 1);
  assert.equal(readFileSync(join(existing, "README.md"), "utf8"), "untouched");
  assert.deepEqual(readdirSync(existing), ["README.md"]);
});

test("two independent generations match and lock hashes describe emitted bytes", (t) => {
  const one = sandbox(t), two = sandbox(t);
  ok(invokes(one, "demo-backend"));
  ok(invokes(two, "demo-backend"));
  const files = planProject("demo-backend", "backend");
  const first = join(one, "demo-backend"), second = join(two, "demo-backend");
  for (const relative of files.keys()) {
    assert.deepEqual(readFileSync(join(first, relative)), readFileSync(join(second, relative)), relative);
  }
  const lock = JSON.parse(readFileSync(join(first, "mach.lock.json"), "utf8"));
  assert.deepEqual(lock.presets.map(({id}) => id), ["mach-base", "backend"]);
  assert.deepEqual(lock.artifacts.map(({path}) => path), [...files.keys()].filter((path) => path !== "mach.lock.json"));
  for (const {path, sha256} of lock.artifacts) assert.equal(digest(readFileSync(join(first, path))), sha256);
});

test("backend generated outside the workspace installs frozen, verifies and runs", {timeout:120000}, (t) => {
  const root = sandbox(t);
  ok(invokes(root, "clean-backend"));
  const app = join(root, "clean-backend");
  const lockfile = join(app, "bun.lock");
  const lockBefore = readFileSync(lockfile);
  ok(run(app, "bun", ["install", "--frozen-lockfile"]));
  ok(run(app, "bun", ["run", "typecheck:tsc"]));
  ok(run(app, "bun", ["run", "verify"]));
  const checker = join(app, "scripts/check-architecture.mjs");
  ok(run(app, process.execPath, [checker]));
  for (const path of ["scripts/adapters/node/check.ts", "scripts/typescript-native.ts", "scripts/typescript-observer.ts", "scripts/adapters/node/policy-adapter.ts", "scripts/index.ts"]) {
    const source = readFileSync(join(app, path), "utf8");
    assert.doesNotMatch(source, /\.\.\/\.\.\/\.\.\/(?:packages|languages)\//);
    assert.doesNotMatch(source, /@mach-stack\/architect\/core/);
  }
  const demo = run(app, "bun", ["run", "demo"]);
  ok(demo);
  assert.match(demo.stdout, /OrderCancelled/);
  assert.deepEqual(readFileSync(lockfile), lockBefore);
  writeFileSync(join(app, "src/kernel/illegal.ts"), 'import "../app/composition.js";\n');
  const bad = run(app, "bun", ["run", "architecture"]);
  assert.equal(bad.status, 1, bad.stdout + bad.stderr);
  assert.match(bad.stderr, /forbidden dependency/);
});

test("P3b1: unified CLI generates and verifies a standalone TypeScript backend", {timeout:180000}, (t) => {
  const root = sandbox(t);
  const mach = fileURLToPath(new URL("../../scripts/mach.ts", import.meta.url));
  const invoke = (...args) => run(root, process.execPath, [mach, ...args]);
  ok(invoke("create", "unified-backend", "--preset", "backend"));
  const app = join(root, "unified-backend");
  const flags = ["--root", app, "--lang", "typescript", "--preset", "backend"];
  const doctor = invoke("doctor", ...flags);
  ok(doctor);
  assert.equal(JSON.parse(doctor.stdout).status, "ready");
  const lock = readFileSync(join(app, "bun.lock"));
  ok(invoke("setup", ...flags));
  ok(invoke("build", ...flags));
  ok(invoke("lint", ...flags));
  ok(invoke("test", ...flags));
  // Project-supplied gate files cannot select the unified required plan.
  writeFileSync(join(app, "mach.gates.json"), JSON.stringify({version:1,gates:[]}));
  const good = invoke("verify", ...flags);
  ok(good);
  assert.deepEqual(JSON.parse(good.stdout).gates.map(g => [g.id,g.status]), [
    ["architecture","passed"],["lint","passed"],["typecheck-tsc","passed"],["test","passed"],["test-node","passed"],
  ]);
  assert.deepEqual(readFileSync(join(app,"bun.lock")),lock);
  for (const extra of [["--gates","mach.gates.json"],["--profile","minimal"],["--lang","go"],["--check-receipt","missing.json"]])
    assert.equal(invoke("verify", ...flags, ...extra).status,2);
  assert.equal(invoke("verify","--root",app,"--preset","backend").status,2);
  assert.equal(invoke("fmt",...flags).status,2);
  writeFileSync(join(app,"src/kernel/illegal.ts"), 'import "../app/composition.js";\n');
  const bad = invoke("verify", ...flags);
  assert.equal(bad.status,1,bad.stderr + bad.stdout);
  assert.equal(JSON.parse(bad.stdout).gates.find(g=>g.id==="architecture").status,"failed");
});
