import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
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

const CLI = fileURLToPath(
  new URL("../../packages/mach-verify/src/cli.mjs", import.meta.url),
);
const inputs = ["dist/policy.json", "spec.md"];
const policyText = '{"rule":"before"}\n';
const specText = "# Spec\n";
const build = "require('node:fs').writeFileSync('dist/result.txt', 'result')";
const artifacts = ["dist/result.txt"];
const plan = (script = build) => ({
  version: 1,
  gates: [
    {
      id: "build",
      argv: [process.execPath, "-e", script],
      cwd: ".",
      timeoutMs: 5000,
    },
  ],
});
const hash = (subject) => createHash("sha256").update(subject).digest("hex");

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "mach-inputs-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  git("init", "-q");
  git("config", "user.name", "Mach fixture");
  git("config", "user.email", "mach-fixture@example.test");
  git("config", "commit.gpgsign", "false");
  writeFileSync(join(root, ".gitignore"), "dist/\n");
  writeFileSync(join(root, "spec.md"), specText);
  git("add", ".gitignore", "spec.md");
  git("commit", "-qm", "initial fixture");
  mkdirSync(join(root, "dist"));
  writeFileSync(join(root, ...inputs[0].split("/")), policyText);
  const head = git("rev-parse", "HEAD");
  const config = join(root, "dist", "gates.json");
  const file = join(root, "dist", "receipt.json");
  const run = (...args) =>
    spawnSync(
      process.execPath,
      [CLI, "--root", root, "--gates", config, ...args],
      { encoding: "utf8" },
    );
  return { root, head, run, config, file };
}

test("CLI binds tracked spec and ignored policy separately from output bytes", (t) => {
  const { root, head, run, config, file } = fixture(t);
  writeFileSync(config, JSON.stringify(plan()));
  const flags = ["--expected-head", head, "--artifact", artifacts[0]];
  const sources = ["--input", inputs[1], "--input", inputs[0]];
  assert.match(run(...sources).stderr, /--input requires --expected-head/);
  const made = run(...flags, ...sources);
  assert.equal(made.status, 0, made.stderr);
  const receipt = JSON.parse(made.stdout);
  assert.deepEqual(receipt.inputs, [
    {
      path: inputs[0],
      bytes: Buffer.byteLength(policyText),
      sha256: hash(policyText),
    },
    {
      path: inputs[1],
      bytes: Buffer.byteLength(specText),
      sha256: hash(specText),
    },
  ]);
  assert.equal(receipt.artifacts[0].sha256, hash("result"));
  writeFileSync(file, made.stdout);
  const verify = (...extra) => run(...flags, "--check-receipt", file, ...extra);
  const checked = verify("--input", inputs[0], "--input", inputs[1]);
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(JSON.parse(checked.stdout).inputCount, 2);
  assert.equal(JSON.parse(checked.stdout).artifactCount, 1);
  assert.match(verify().stderr, /input selection/);
  assert.match(verify("--input", inputs[0]).stderr, /input selection/);
  writeFileSync(
    join(root, ...inputs[0].split("/")),
    policyText.replace("before", "afters"),
  );
  const changed = verify(...sources);
  assert.equal(changed.status, 2);
  assert.match(changed.stderr, /input bytes changed: dist\/policy\.json/);
  rmSync(join(root, ...inputs[0].split("/")));
  assert.match(verify(...sources).stderr, /Input dist\/policy\.json: ENOENT/);
});

test("CLI takes the input snapshot before gates and refuses a change during gates", (t) => {
  const { root, head, run, config } = fixture(t);
  const args = ["--expected-head", head, "--input", inputs[0]];
  writeFileSync(config, JSON.stringify(plan()));
  const badPath = run("--expected-head", head, "--input", "../spec.md");
  assert.equal(badPath.status, 2);
  const absent = run("--expected-head", head, "--input", "dist/missing");
  assert.equal(absent.status, 2);
  assert.match(absent.stderr, /ENOENT/);
  const overlap = run(...args, "--artifact", "DIST/POLICY.JSON");
  assert.match(overlap.stderr, /must not overlap/);
  assert.equal(existsSync(join(root, "dist", "result.txt")), false);
  writeFileSync(
    config,
    JSON.stringify(
      plan("require('node:fs').writeFileSync('dist/policy.json', 'changed')"),
    ),
  );
  const attempted = run(...args);
  assert.equal(attempted.status, 2);
  assert.match(attempted.stderr, /input bytes changed/);
  assert.equal(attempted.stdout, "");
});

test("input flags do not weaken artifact-only, failed or canceled receipts", async (t) => {
  const { root, head } = fixture(t);
  const old = await issueReceipt(root, plan(), head, undefined, { artifacts });
  assert.equal(Object.hasOwn(old, "inputs"), false);
  assert.equal(
    checkReceipt(root, plan(), head, old, undefined, { artifacts }).status,
    "verified",
  );
  assert.throws(
    () =>
      checkReceipt(root, plan(), head, old, undefined, { artifacts, inputs }),
    /input selection/,
  );
  for (const [manifest, signal] of [
    [plan("process.exit(1)"), undefined],
    [plan(), AbortSignal.abort()],
  ]) {
    const receipt = await issueReceipt(root, manifest, head, undefined, {
      inputs,
      signal,
    });
    assert.equal(receipt.report.status, "failed");
    assert.throws(
      () => checkReceipt(root, manifest, head, receipt, undefined, { inputs }),
      /complete passing report/,
    );
  }
});
