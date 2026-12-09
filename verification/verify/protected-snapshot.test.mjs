import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stageProtectedCandidate } from "../../packages/mach-verify/src/wiring.ts";
import { parseSnapshotInventory, MAX_SNAPSHOT_BLOB } from "../../packages/mach-verify/src/domain/protected-snapshot.ts";

const oid = "a".repeat(40);
const entry = (mode, type, path) => mode + " " + type + " " + oid + "\t" + path + "\0";
const dir = (path) => entry("040000", "tree", path);
const file = (path) => entry("100644", "blob", path);
test("inventory validates all parents, types, paths, aliases and bounds", () => {
  const list = parseSnapshotInventory(file("src/main.ts") + dir("src") + file(".gitignore"), 40);
  assert.deepEqual(list.map(({ path }) => path), [".gitignore", "src", "src/main.ts"]);
  assert.ok(Object.isFrozen(list[0]));
  for (const bad of [
    file("a/b"), dir("a") + file("A/b"), file("a") + file("a/b"),
    dir("a") + dir("A"), file("a") + file("A"), file("../a"),
    file(".git/config"), file("a\nb"), file("a\\b"), file("a").slice(0, -1),
    entry("120000", "blob", "link"), entry("160000", "commit", "submodule"),
    entry("040000", "blob", "bad"), file("x").repeat(4097),
  ]) assert.throws(() => parseSnapshotInventory(bad, 40));
  assert.throws(() => parseSnapshotInventory(file("a"), 64));
});
const policy = { version: 1, project: "acme/app", revision: oid, rules: [
  { path: "package.json", kind: "file", owner: "acme/security" },
] };
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "mach-snapshot-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const work = join(root, "work"), repo = join(root, "objects.git"), parent = join(root, "staging");
  mkdirSync(work); mkdirSync(parent);
  const git = (...args) => execFileSync("git", args, { cwd: work, encoding: "utf8" }).trim();
  git("init", "-q"); git("config", "user.name", "Fixture"); git("config", "user.email", "fixture@example.invalid");
  git("config", "core.filemode", "true");
  const commit = (msg) => { git("add", "-A"); git("commit", "-qm", msg); return git("rev-parse", "HEAD"); };
  const clone = () => git("clone", "-q", "--bare", work, repo);
  const gitExecutable = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
  const stage = (base, head, approvals = [], extra = {}) => stageProtectedCandidate({
    repository: repo, workspaceParent: parent, gitExecutable, base, head, policy, approvals, ...extra,
  });
  return { work, repo, parent, git, commit, clone, stage };
}
test("real Git stages exact committed binary and executable files without archive filters or worktree data", (t) => {
  const f = fixture(t);
  writeFileSync(join(f.work, "package.json"), "{}\n");
  const base = f.commit("base");
  mkdirSync(join(f.work, "src"));
  const binary = Buffer.from([0, 255, 13, 10, 128]);
  writeFileSync(join(f.work, "src", "payload.bin"), binary);
  writeFileSync(join(f.work, ".gitattributes"), "src/payload.bin export-ignore\n");
  writeFileSync(join(f.work, "run.sh"), "#!/bin/sh\nexit 99\n");
  chmodSync(join(f.work, "run.sh"), 0o755);
  const head = f.commit("candidate");
  f.clone();
  writeFileSync(join(f.work, "untracked"), "not part of commit");
  const staged = f.stage(base, head);
  assert.equal(staged.status, "staged");
  assert.equal(staged.tree, f.git("rev-parse", head + "^{tree}"));
  assert.equal(staged.files, 4);
  assert.deepEqual(readFileSync(join(staged.root, "src", "payload.bin")), binary);
  assert.equal(statSync(join(staged.root, "run.sh")).mode & 0o777, 0o700);
  assert.equal(statSync(staged.root).mode & 0o777, 0o700);
  assert.deepEqual(readdirSync(staged.root).sort(), [".gitattributes", "package.json", "run.sh", "src"]);
  assert.throws(() => f.stage(base, "HEAD"));
  assert.throws(() => f.stage(base, head, [], { repository: f.work }));
  assert.throws(() => f.stage(base, head, [], { workspaceParent: f.repo }));
  assert.throws(() => f.stage(head, base));
});
test("denied ownership creates no workspace; exact approval permits staging", (t) => {
  const f = fixture(t);
  writeFileSync(join(f.work, "package.json"), "{}\n");
  const base = f.commit("base");
  writeFileSync(join(f.work, "package.json"), "{\"scripts\":{}}\n");
  const head = f.commit("candidate"); f.clone();
  assert.equal(f.stage(base, head).status, "denied");
  assert.deepEqual(readdirSync(f.parent), []);
  const approval = { version: 1, project: policy.project, policyRevision: oid, base, head,
    owner: "acme/security", paths: ["package.json"] };
  assert.equal(f.stage(base, head, [approval]).status, "staged");
});
test("unchanged symlink fails without leftover workspace", (t) => {
  const f = fixture(t);
  writeFileSync(join(f.work, "a"), "ok");
  symlinkSync("a", join(f.work, "link"));
  const base = f.commit("base with link");
  writeFileSync(join(f.work, "b"), "new");
  const head = f.commit("unchanged link"); f.clone();
  assert.throws(() => f.stage(base, head), /Unsupported tree entry/);
  assert.deepEqual(readdirSync(f.parent), []);
});
test("oversized regular blob cleans partially staged data", (t) => {
  const f = fixture(t);
  writeFileSync(join(f.work, "a"), "ok");
  const base = f.commit("base");
  writeFileSync(join(f.work, "z"), Buffer.alloc(MAX_SNAPSHOT_BLOB + 1));
  const head = f.commit("oversized"); f.clone();
  assert.throws(() => f.stage(base, head), /byte limit/);
  assert.deepEqual(readdirSync(f.parent), []);
});

test("shallow bare object stores are rejected", (t) => {
  const f = fixture(t);
  writeFileSync(join(f.work, "a"), "base");
  f.commit("base");
  writeFileSync(join(f.work, "a"), "head");
  const head = f.commit("head");
  f.git("clone", "-q", "--bare", "--depth=1", "file://" + f.work, f.repo);
  assert.throws(() => f.stage(head, head), /non-shallow bare/);
  assert.deepEqual(readdirSync(f.parent), []);
});
