import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  checkReceipt,
  issueReceipt,
} from "../../packages/mach-verify/src/receipt.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "mach-artifacts-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  git("init", "-q");
  git("config", "user.name", "Mach fixture");
  git("config", "user.email", "mach-fixture@example.test");
  git("config", "commit.gpgsign", "false");
  writeFileSync(join(root, ".gitignore"), "dist/\n");
  git("add", ".gitignore");
  git("commit", "-qm", "initial fixture");
  mkdirSync(join(root, "dist"));
  return { root, head: git("rev-parse", "HEAD") };
}

const CLI = fileURLToPath(
  new URL("../../packages/mach-verify/src/cli.mjs", import.meta.url),
);
const gate = (id, script) => ({
  id,
  argv: [process.execPath, "-e", script],
  cwd: ".",
  timeoutMs: 5000,
});
const make = (script = "") => ({
  version: 1,
  gates: [gate("build", script), gate("test", ""), gate("check", "")],
});
const plan = make(
  "const f=require('node:fs'); f.writeFileSync('dist/b.bin', 'abc'); f.writeFileSync('dist/a.bin', 'xyz');",
);
const selection = {
  name: "strict",
  requirements: {
    version: 1,
    common: ["build"],
    profiles: { minimal: [], standard: ["test"], strict: ["check"] },
  },
};
const opts = { artifacts: ["dist/b.bin", "dist/a.bin"] };

test("CLI receipt binds the bytes, sorted path set, revision and profile", (t) => {
  const { root, head } = fixture(t);
  const config = join(root, "dist", "plan.json");
  const requirements = join(root, "dist", "requirements.json");
  const file = join(root, "dist", "receipt.json");
  writeFileSync(config, JSON.stringify(plan));
  writeFileSync(requirements, JSON.stringify(selection.requirements));
  const args = [
    "--root",
    root,
    "--gates",
    config,
    "--profile",
    "strict",
    "--requirements",
    requirements,
  ];
  const run = (...extra) =>
    spawnSync(process.execPath, [CLI, ...args, ...extra], { encoding: "utf8" });
  const flags = ["--artifact", "dist/b.bin", "--artifact", "dist/a.bin"];
  assert.equal(run(...flags).status, 2);
  const issued = run("--expected-head", head, ...flags);
  assert.equal(issued.status, 0, issued.stderr);
  const receipt = JSON.parse(issued.stdout);
  assert.deepEqual(receipt.artifacts, [
    {
      path: "dist/a.bin",
      bytes: 3,
      sha256: createHash("sha256").update("xyz").digest("hex"),
    },
    {
      path: "dist/b.bin",
      bytes: 3,
      sha256: createHash("sha256").update("abc").digest("hex"),
    },
  ]);
  writeFileSync(file, issued.stdout);
  const checked = run(
    "--expected-head",
    head,
    "--check-receipt",
    file,
    "--artifact",
    "dist/a.bin",
    "--artifact",
    "dist/b.bin",
  );
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(JSON.parse(checked.stdout).artifactCount, 2);
  assert.throws(
    () => checkReceipt(root, plan, head, receipt, selection),
    /artifact selection/,
  );
  assert.throws(
    () =>
      checkReceipt(root, plan, head, receipt, selection, {
        artifacts: ["dist/a.bin"],
      }),
    /artifact selection/,
  );
  assert.throws(
    () =>
      checkReceipt(
        root,
        plan,
        head,
        receipt,
        { ...selection, name: "standard" },
        opts,
      ),
    /profile/,
  );
  assert.throws(
    () => checkReceipt(root, make(), head, receipt, selection, opts),
    /configuration/,
  );
  assert.throws(
    () =>
      checkReceipt(
        root,
        plan,
        "0".repeat(head.length),
        receipt,
        selection,
        opts,
      ),
    /Git HEAD/,
  );
  const forged = structuredClone(receipt);
  forged.artifacts[0].sha256 = forged.artifacts[1].sha256;
  assert.throws(
    () => checkReceipt(root, plan, head, forged, selection, opts),
    /artifact bytes changed/,
  );
  writeFileSync(join(root, "dist", "a.bin"), "abc");
  writeFileSync(join(root, "dist", "b.bin"), "xyz");
  assert.throws(
    () => checkReceipt(root, plan, head, receipt, selection, opts),
    /artifact bytes changed/,
  );
  rmSync(join(root, "dist", "b.bin"));
  assert.throws(
    () => checkReceipt(root, plan, head, receipt, selection, opts),
    /ENOENT/,
  );
});

test("artifact paths fail closed and invalid selection does not start gates", async (t) => {
  const { root, head } = fixture(t);
  for (const artifacts of [
    [],
    ["."],
    ["../x"],
    ["/tmp/file"],
    ["C:\\file"],
    ["dist/a\n"],
    [".GiT/index"],
    ["dist//file"],
    ["dist/NUL.bin"],
    ["dist/log."],
    ["dist/a", "dist/A"],
    ["dist/*"],
    Array.from({ length: 17 }, (_, i) => `dist/x${i}`),
  ]) {
    await assert.rejects(
      issueReceipt(root, plan, head, undefined, { artifacts }),
      /artifact/i,
    );
  }
  assert.equal(existsSync(join(root, "dist", "a.bin")), false);
  await assert.rejects(
    issueReceipt(root, make(), head, undefined, { artifacts: ["dist/absent"] }),
    /ENOENT/,
  );
  await assert.rejects(
    issueReceipt(root, make(), head, undefined, { artifacts: ["dist"] }),
    /regular/,
  );
  const oversized = join(root, "dist", "large.bin");
  writeFileSync(oversized, "");
  truncateSync(oversized, 32 * 1024 * 1024 + 1);
  await assert.rejects(
    issueReceipt(root, make(), head, undefined, {
      artifacts: ["dist/large.bin"],
    }),
    /byte limit/,
  );
});

test("symlinks, hard links and named pipes are not hashed", {
  skip: process.platform === "win32",
}, async (t) => {
  const { root, head } = fixture(t);
  const d = join(root, "dist");
  const original = join(d, "original");
  writeFileSync(original, "payload");
  symlinkSync(original, join(d, "symlink"));
  symlinkSync(d, join(d, "alias"), "dir");
  linkSync(original, join(d, "hardlink"));
  execFileSync("mkfifo", [join(d, "fifo")]);
  for (const file of [
    "symlink",
    "alias/original",
    "fifo",
    "hardlink",
    "original",
  ]) {
    await assert.rejects(
      issueReceipt(root, make(), head, undefined, {
        artifacts: [`dist/${file}`],
      }),
      /regular/,
    );
  }
});

test("failed and pre-canceled runs never supply passing artifact receipts", async (t) => {
  const { root, head } = fixture(t);
  for (const [manifest, signal] of [
    [make("process.exit(1)"), undefined],
    [make(), AbortSignal.abort()],
  ]) {
    const receipt = await issueReceipt(root, manifest, head, selection, {
      ...opts,
      signal,
    });
    assert.equal(receipt.report.status, "failed");
    assert.deepEqual(receipt.artifacts, []);
    assert.throws(
      () => checkReceipt(root, manifest, head, receipt, selection, opts),
      /complete passing report/,
    );
  }
});
