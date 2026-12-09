import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runIsolatedRequiredGates } from "../../packages/mach-verify/src/wiring.ts";

test("real Docker: gate isolation, authority denial, status and cleanup", (t) => {
  const root = mkdtempSync(join(tmpdir(), "mach-isolated-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const work = join(root, "work"), repo = join(root, "objects.git"), parent = join(root, "staging");
  mkdirSync(work); mkdirSync(parent);
  const sentinel = join(root, "authority-secret");
  writeFileSync(sentinel, "trusted-secret");
  process.env.MACH_FIXTURE_SECRET = "do-not-inherit";
  t.after(() => { delete process.env.MACH_FIXTURE_SECRET; });
  const git = (...args) => execFileSync("git", args, { cwd: work, encoding: "utf8" }).trim();
  git("init", "-q"); git("config", "user.name", "Fixture"); git("config", "user.email", "fixture@example.invalid");
  const commit = (msg) => { git("add", "-A"); git("commit", "-qm", msg); return git("rev-parse", "HEAD"); };
  writeFileSync(join(work, "protected.json"), "{}");
  writeFileSync(join(work, "ordinary.txt"), "original");
  const base = commit("base");
  writeFileSync(join(work, "mach.gates.json"), '{"version":1,"gates":[]}');
  const head = commit("candidate");
  writeFileSync(join(work, "protected.json"), '{"changed":true}');
  const deniedHead = commit("denied");
  git("clone", "-q", "--bare", work, repo);
  const image = process.env.MACH_ISOLATION_TEST_IMAGE;
  assert.match(image ?? "", /^sha256:[a-f0-9]{64}$/);
  const dockerExecutable = execFileSync("which", ["docker"], { encoding: "utf8" }).trim();
  const snapshot = { repository: repo, workspaceParent: parent,
    gitExecutable: execFileSync("which", ["git"], { encoding: "utf8" }).trim(),
    base, head, policy: { version: 1, project: "acme/app", revision: base, rules: [
      { path: "protected.json", kind: "file", owner: "acme/security" },
    ] }, approvals: [] };
  const gate = (id, script, timeoutMs = 30_000, extra = []) => ({ id, cwd: ".", argv: ["sh", "-ec", script, "fixture", ...extra], timeoutMs });
  const run = (gates, extra = {}) => runIsolatedRequiredGates({
    snapshot, dockerExecutable, image, requiredManifest: { version: 1, gates }, ...extra,
  });
  const baselineContainers = execFileSync(dockerExecutable, ["ps", "-a", "--filter", "name=mach-gate-", "--format", "{{.Names}}"], { encoding: "utf8" }).trim().split("\n").sort();
  const denied = run([gate("never", "exit 1")], { snapshot: { ...snapshot, head: deniedHead }, image: "sha256:" + "0".repeat(64) });
  assert.equal(denied.status, "denied");
  assert.deepEqual(readdirSync(parent), []);
  const result = run([
    gate("boundary", 'test "$(id -u)" -ne 0; test -z "${MACH_FIXTURE_SECRET+x}"; test ! -e "$1"; test ! -e /var/run/docker.sock; test "$(cat ordinary.txt)" = original; ! (echo bad > /snapshot/ordinary.txt); ! (echo bad > /root/probe); grep -q " / .* ro[, ]" /proc/mounts; test ! -e /sys/class/net/eth0; echo changed > ordinary.txt; echo temp > /tmp/probe; test "$2" = "literal; arg"', 30_000, [sentinel, "literal; arg"]),
    gate("fresh", 'test "$(cat ordinary.txt)" = original; test ! -e /tmp/probe; test -f mach.gates.json'),
    gate("fail", "exit 7"),
    gate("timeout", "sleep 30", 1500),
    gate("overflow", "yes x"),
    gate("after-failure", "true"),
  ]);
  assert.equal(result.status, "executed");
  assert.equal(result.tree, git("rev-parse", head + "^{tree}"));
  assert.equal(result.report.status, "failed");
  assert.deepEqual(result.report.gates.map(g => g.status), ["passed", "passed", "failed", "timed-out", "infrastructure-error", "passed"]);
  assert.equal(result.report.gates[2].exitCode, 7);
  assert.equal(readFileSync(sentinel, "utf8"), "trusted-secret");
  assert.deepEqual(readdirSync(parent), []);
  const passing = run([gate("pass", "true")]);
  assert.equal(passing.report.status, "passed");
  assert.deepEqual(readdirSync(parent), []);
  assert.deepEqual(execFileSync(dockerExecutable, ["ps", "-a", "--filter", "name=mach-gate-", "--format", "{{.Names}}"], { encoding: "utf8" }).trim().split("\n").sort(), baselineContainers);
});
