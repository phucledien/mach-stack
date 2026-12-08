import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  checkReceipt,
  issueReceipt,
} from "../../packages/mach-verify/src/receipt.mjs";

const cli = fileURLToPath(
  new URL("../../packages/mach-verify/src/cli.mjs", import.meta.url),
);
const node = process.execPath;
const gate = (id, script) => ({
  id,
  argv: [node, "-e", script],
  timeoutMs: 5000,
  cwd: ".",
});
const manifest = {
  version: 1,
  gates: [
    gate("typecheck", "console.log('typechecked')"),
    gate("tests", "console.log('tested')"),
  ],
};

function fixture(t) {
  const outer = mkdtempSync(join(tmpdir(), "mach-receipt-"));
  const root = join(outer, "repo");
  mkdirSync(root);
  t.after(() => rmSync(outer, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const tracked = join(root, "feature.txt");
  git("init", "-q");
  git("config", "user.name", "Mach fixture");
  git("config", "user.email", "mach-fixture@example.test");
  git("config", "commit.gpgsign", "false");
  writeFileSync(tracked, "original\n");
  git("add", "feature.txt");
  git("commit", "-qm", "initial fixture");
  return { outer, root, git, tracked, head: git("rev-parse", "HEAD") };
}

test("a clean full commit and semantically equivalent manifest validate without rerunning gates", async (t) => {
  const { root, head, outer } = fixture(t);
  const receipt = await issueReceipt(root, manifest, head);
  assert.equal(receipt.head, head);
  assert.match(receipt.manifestDigest, /^[0-9a-f]{64}$/);
  assert.match(receipt.reportDigest, /^[0-9a-f]{64}$/);
  assert.equal(receipt.report.status, "passed");
  const reordered = {
    gates: manifest.gates.map(({ id, argv, timeoutMs, cwd }) => ({
      argv,
      timeoutMs,
      cwd,
      id,
    })),
    version: 1,
  };
  assert.deepEqual(checkReceipt(root, reordered, head, receipt), {
    kind: "mach-verify-receipt",
    version: 1,
    status: "verified",
    head,
    gateCount: 2,
  });

  const config = join(outer, "plan.json");
  const file = join(outer, "receipt.json");
  writeFileSync(config, JSON.stringify(manifest));
  const args = ["--root", root, "--gates", config, "--expected-head", head];
  const run = (...extra) =>
    spawnSync(node, [cli, ...args, ...extra], { encoding: "utf8" });
  const produced = run();
  assert.equal(produced.status, 0, produced.stderr);
  writeFileSync(file, produced.stdout);
  const checked = run("--check-receipt", file);
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(JSON.parse(checked.stdout).status, "verified");
});

test("different SHA, manifest, incomplete reports and edited logs cannot validate", async (t) => {
  const { root, head, tracked, git } = fixture(t);
  const receipt = await issueReceipt(root, manifest, head);

  assert.throws(
    () =>
      checkReceipt(
        root,
        { ...manifest, gates: [...manifest.gates].reverse() },
        head,
        receipt,
      ),
    /configuration changed/,
  );
  const moreTime = {
    ...manifest,
    gates: [{ ...manifest.gates[0], timeoutMs: 6000 }, manifest.gates[1]],
  };
  assert.throws(
    () => checkReceipt(root, moreTime, head, receipt),
    /configuration changed/,
  );
  const missing = structuredClone(receipt);
  missing.report.gates.pop();
  assert.throws(
    () => checkReceipt(root, manifest, head, missing),
    /complete passing report/,
  );
  const swapped = structuredClone(receipt);
  swapped.report.gates.reverse();
  assert.throws(
    () => checkReceipt(root, manifest, head, swapped),
    /complete passing gate plan/,
  );
  const edited = structuredClone(receipt);
  edited.report.gates[0].stdout.text = "edited message";
  assert.throws(
    () => checkReceipt(root, manifest, head, edited),
    /digest mismatch/,
  );
  const failureManifest = {
    version: 1,
    gates: [gate("failed-test", "process.exit(7)")],
  };
  const failure = await issueReceipt(root, failureManifest, head);
  assert.equal(failure.report.status, "failed");
  assert.throws(
    () => checkReceipt(root, failureManifest, head, failure),
    /complete passing report/,
  );

  writeFileSync(tracked, "new commit\n");
  git("commit", "-am", "next revision");
  const next = git("rev-parse", "HEAD");
  assert.throws(
    () => checkReceipt(root, manifest, head, receipt),
    /HEAD does not match/,
  );
  assert.throws(
    () => checkReceipt(root, manifest, next, receipt),
    /different Git commit/,
  );
});

test("dirty, hidden-index and modified-during-run checkouts are rejected", async (t) => {
  const { root, head, tracked, git } = fixture(t);
  await assert.rejects(
    issueReceipt(root, manifest, head.slice(0, 8)),
    /full lowercase Git commit/,
  );
  const receipt = await issueReceipt(root, manifest, head);
  const untracked = join(root, "untracked.txt");
  writeFileSync(untracked, "dirty");
  assert.throws(
    () => checkReceipt(root, manifest, head, receipt),
    /clean Git worktree/,
  );
  rmSync(untracked);
  writeFileSync(tracked, "staged");
  git("add", "feature.txt");
  await assert.rejects(
    issueReceipt(root, manifest, head),
    /clean Git worktree/,
  );
  git("restore", "--staged", "--worktree", "feature.txt");
  git("update-index", "--assume-unchanged", "feature.txt");
  await assert.rejects(issueReceipt(root, manifest, head), /assume-unchanged/);
  git("update-index", "--no-assume-unchanged", "feature.txt");
  git("update-index", "--skip-worktree", "feature.txt");
  await assert.rejects(issueReceipt(root, manifest, head), /skip-worktree/);
  git("update-index", "--no-skip-worktree", "feature.txt");

  const writer = gate(
    "writer",
    "require('node:fs').writeFileSync('feature.txt','changed mid-run')",
  );
  await assert.rejects(
    issueReceipt(root, { version: 1, gates: [writer] }, head),
    /clean Git worktree/,
  );
});
