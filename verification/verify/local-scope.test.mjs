import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { localScopePlan } from "../../packages/mach-verify/src/local-scope.mjs";

const CLI = fileURLToPath(
  new URL("../../packages/mach-verify/src/cli.mjs", import.meta.url),
);
const manifest = {
  version: 1,
  gates: ["ts", "go", "shared"].map((id) => ({
    id,
    argv: [process.execPath, "-e", `console.log("${id}")`],
    cwd: ".",
    timeoutMs: 5000,
  })),
};
const config = {
  version: 1,
  rules: [
    { path: "go/", gates: ["go"] },
    { path: "ts/", gates: ["ts"] },
    { path: "ts/also-shared", gates: ["shared"] },
  ],
};

function fixture(t) {
  const outer = mkdtempSync(join(tmpdir(), "mach-scope-"));
  const root = join(outer, "repo");
  mkdirSync(root);
  t.after(() => rmSync(outer, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  function write(file, content) {
    const target = join(root, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  git("init", "-q");
  git("config", "user.name", "Mach fixture");
  git("config", "user.email", "mach-fixture@example.test");
  git("config", "commit.gpgsign", "false");
  write("ts/a", "old-ts");
  write("go/b", "old-go");
  write("ts/also-shared", "old-shared");
  git("add", ".");
  git("commit", "-qm", "initial fixture");
  const base = git("rev-parse", "HEAD");
  const gates = join(outer, "gates.json");
  const scope = join(outer, "scope.json");
  writeFileSync(gates, JSON.stringify(manifest));
  writeFileSync(scope, JSON.stringify(config));
  const cli = (...args) =>
    spawnSync(
      process.execPath,
      [CLI, "--root", root, "--gates", gates, ...args],
      { encoding: "utf8" },
    );
  const run = (...args) =>
    cli("--local-scope", scope, "--local-base", base, ...args);
  return { root, base, write, git, run, scope, cli };
}

function report(run) {
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

const ids = (value) => value.gates.map(({ id }) => id);

test("CLI selects only mapped gates and refuses all receipt/profile combinations", (t) => {
  const { write, run, cli, scope, base } = fixture(t);
  write("go/b", "new go");
  const result = report(run);
  assert.deepEqual(ids(result), ["go"]);
  assert.deepEqual(result.scope, {
    kind: "local-only",
    base,
    selection: "mapped",
    changedFileCount: 1,
    reason: "mapped-paths",
  });
  assert.equal(Object.hasOwn(result, "report"), false);
  for (const flags of [
    ["--expected-head", base],
    ["--check-receipt", "unused.json"],
    ["--artifact", "go/b"],
    ["--input", "go/b"],
    ["--tools", "unused.json"],
    ["--profile", "strict", "--requirements", "unused.json"],
  ]) {
    const blocked = run(...flags);
    assert.equal(blocked.status, 2);
    assert.match(blocked.stderr, /Local scope cannot be combined/);
    assert.equal(blocked.stdout, "");
  }
  assert.match(cli("--local-scope", scope).stderr, /supplied together/);
  assert.match(
    cli("--local-scope", scope, "--local-base", "HEAD").stderr,
    /full lowercase Git commit/,
  );
});

test("committed, staged, unstaged and untracked changes all contribute with nested rule union", (t) => {
  const { root, base, write, git, run } = fixture(t);
  write("go/b", "committed");
  git("add", "go/b");
  git("commit", "-qm", "committed go");
  assert.deepEqual(ids(report(run)), ["go"]);
  write("ts/a", "staged");
  git("add", "ts/a");
  write("ts/a", "old-ts");
  assert.deepEqual(ids(report(run)), ["ts", "go"]);
  write("ts/also-shared", "unstaged");
  write("go/new", "untracked");
  const result = report(run);
  assert.deepEqual(ids(result), ["ts", "go", "shared"]);
  assert.equal(result.scope.changedFileCount, 4);
  assert.equal(
    localScopePlan(root, manifest, base, config).scope.selection,
    "mapped",
  );
});

test("renames count both ends; unfamiliar paths require the full plan", (t) => {
  const { root, write, git, run } = fixture(t);
  renameSync(join(root, "ts/a"), join(root, "go/a"));
  git("add", "-A");
  const moved = report(run);
  assert.deepEqual(ids(moved), ["ts", "go"]);
  assert.equal(moved.scope.changedFileCount, 2);
  write("ts-other/not-a-prefix", "unmapped");
  const unknown = report(run);
  assert.equal(unknown.scope.reason, "unmapped-path");
  assert.deepEqual(ids(unknown), ["ts", "go", "shared"]);
});

test("empty changes and case-only renames fall back; invalid policies fail before gates", (t) => {
  const { root, base, write, git, run, scope } = fixture(t);
  assert.equal(report(run).scope.reason, "no-changes");
  git("-c", "core.ignorecase=false", "mv", "-f", "ts/a", "ts/A");
  const alias = report(run);
  assert.equal(alias.scope.reason, "uncertain-change-set");
  assert.deepEqual(ids(alias), ["ts", "go", "shared"]);
  for (const rules of [
    [{ path: "../ts/", gates: ["ts"] }],
    [{ path: "ts/", gates: ["missing"] }],
    [
      { path: "ts/", gates: ["ts"] },
      { path: "TS/", gates: ["go"] },
    ],
  ]) {
    writeFileSync(scope, JSON.stringify({ version: 1, rules }));
    assert.match(run().stderr, /Invalid local scope/);
    assert.equal(run().stdout, "");
  }
  writeFileSync(scope, JSON.stringify(config));
  git("reset", "--hard", base);
  git("update-index", "--assume-unchanged", "ts/a");
  write("ts/a", "hidden change");
  const hidden = report(run);
  assert.equal(hidden.scope.reason, "uncertain-change-set");
  assert.deepEqual(ids(hidden), ["ts", "go", "shared"]);
  assert.throws(
    () => localScopePlan(join(root, "ts"), manifest, base, config),
    /Git worktree root/,
  );
});
