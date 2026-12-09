import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, renameSync, chmodSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { authorizeProtectedChanges } from "../../packages/mach-verify/src/index.ts";
import { checkProtectedChanges } from "../../packages/mach-verify/src/wiring.ts";

const base = "a".repeat(40), head = "b".repeat(40), revision = "c".repeat(40);
const old = "d".repeat(40), next = "e".repeat(40), zero = "0".repeat(40);
const policy = { version: 1, project: "acme/app", revision, rules: [
  { path: ".github", kind: "tree", owner: "acme/security" },
  { path: "specs", kind: "tree", owner: "acme/security" },
  { path: "specs/temporal.json", kind: "file", owner: "local/temporal" },
  { path: "package.json", kind: "file", owner: "acme/security" },
] };
const raw = (path, before = old, after = next, beforeMode = "100644", afterMode = "100644", kind = "M") =>
  ":" + beforeMode + " " + afterMode + " " + before + " " + after + " " + kind + "\0" + path + "\0";
const approval = (owner, paths, extra = {}) => ({
  version: 1, project: policy.project, policyRevision: revision, base, head, owner, paths, ...extra,
});
const check = (diff, approvals = [], p = policy) => authorizeProtectedChanges(p, base, head, diff, approvals);

test("unprotected changes are observed, all matching owners must independently approve", () => {
  const diff = raw("src/app.ts") + raw("specs/temporal.json");
  const denied = check(diff, [approval("acme/security", ["specs/temporal.json"])]);
  assert.equal(denied.status, "denied");
  assert.deepEqual(denied.missingOwners, ["local/temporal"]);
  const allowed = check(diff, [approval("local/temporal", ["specs/temporal.json"]), approval("acme/security", ["specs/temporal.json"])]);
  assert.equal(allowed.status, "authorized");
  assert.deepEqual(allowed.changes.map(({ path, owners }) => [path, owners]), [
    ["specs/temporal.json", ["acme/security", "local/temporal"]], ["src/app.ts", []],
  ]);
  assert.ok(Object.isFrozen(allowed.changes[0].owners));
  assert.equal(check(raw("src/app.ts")).status, "authorized");
  assert.equal(check("").status, "authorized");
});

test("protected additions, deletions, mode-only changes and ancestor shadowing", () => {
  const diff = raw(".github/workflows/new.yml", zero, next, "000000", "100644", "A") +
    raw("specs/old.md", old, zero, "100644", "000000", "D") +
    raw("package.json", old, old, "100644", "100755") + raw("SPECS");
  assert.equal(check(diff).status, "denied");
  assert.deepEqual(check(diff).changes.map(({ path }) => path), [".github/workflows/new.yml", "SPECS", "package.json", "specs/old.md"]);
  assert.deepEqual(check(raw("specs")).missingOwners, ["acme/security", "local/temporal"]);
  assert.equal(check(raw("PACKAGE.JSON")).status, "denied");
  assert.equal(check(raw("specs-other/file")).status, "authorized");
});

test("stale, overbroad, wrong owner, duplicate and candidate-shaped records fail closed", () => {
  const diff = raw("package.json");
  const good = approval("acme/security", ["package.json"]);
  assert.equal(check(diff, [good]).status, "authorized");
  for (const bad of [
    { ...good, head: base }, { ...good, base: head }, { ...good, policyRevision: head },
    { ...good, project: "other/app" }, { ...good, owner: "local/temporal" },
    { ...good, paths: ["package.json", "src/app.ts"] }, { ...good, paths: ["PACKAGE.JSON"] },
    { ...good, paths: [] }, { ...good, signed: true },
  ]) assert.throws(() => check(diff, [bad]));
  assert.throws(() => check(diff, [good, good]));
  assert.throws(() => check("", [good]));
  assert.throws(() => check(diff, [], { ...policy, rules: [] }));
  assert.throws(() => check(diff, [], { ...policy, rules: [...policy.rules, policy.rules[0]] }));
});

test("malformed paths, objects, types and ambiguous observations fail closed", () => {
  for (const path of ["../specs/a", "/etc/passwd", "a//b", "a\\b", "a/.git/b", "a/CON.txt", "a.", "a\nb", "a b"]) {
    assert.throws(() => check(raw(path)));
  }
  for (const diff of [
    raw("a").slice(0, -1), raw("a", "d", next), raw("a", zero, next),
    raw("a", old, next, "120000", "100644"), raw("a", old, next, "160000", "100644"),
    raw("a") + raw("A"), raw("a", old, old), raw("a", old, next, "100644", "100644", "R"),
  ]) assert.throws(() => check(diff));
  assert.throws(() => authorizeProtectedChanges(policy, "main", head, "", []));
  assert.throws(() => authorizeProtectedChanges(policy, base, base, raw("a"), []));
});

test("real Git: pinned committed changes, rename endpoints, mode changes and symlink rejection", (t) => {
  const root = mkdtempSync(join(tmpdir(), "mach-ownership-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const commit = (message) => { git("add", "-A"); git("commit", "-qm", message); return git("rev-parse", "HEAD"); };
  git("init", "-q"); git("config", "user.name", "Fixture"); git("config", "user.email", "fixture@example.invalid");
  git("config", "core.filemode", "true");
  mkdirSync(join(root, "specs")); writeFileSync(join(root, "specs", "old.md"), "acceptance\n");
  writeFileSync(join(root, "package.json"), "{}\n");
  const from = commit("base");
  renameSync(join(root, "specs", "old.md"), join(root, "ordinary.md"));
  chmodSync(join(root, "package.json"), 0o755);
  const to = commit("candidate");
  writeFileSync(join(root, "uncommitted.txt"), "not in candidate");
  const denied = checkProtectedChanges(root, policy, from, to, []);
  assert.equal(denied.status, "denied");
  assert.deepEqual(denied.changes.map(({ path, beforeMode, afterMode }) => [path, beforeMode, afterMode]), [
    ["ordinary.md", "000000", "100644"], ["package.json", "100644", "100755"], ["specs/old.md", "100644", "000000"],
  ]);
  const approved = approval("acme/security", ["specs/old.md", "package.json"], { base: from, head: to });
  assert.equal(checkProtectedChanges(root, policy, from, to, [approved]).status, "authorized");
  assert.throws(() => checkProtectedChanges(root, policy, from, "HEAD", []));
  symlinkSync("ordinary.md", join(root, "link"));
  const special = commit("symlink");
  assert.throws(() => checkProtectedChanges(root, policy, to, special, []));
  assert.throws(() => checkProtectedChanges(root, policy, from, special, [approved]));
});
