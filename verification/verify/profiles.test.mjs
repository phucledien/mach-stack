import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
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
import { planFor } from "../../packages/mach-verify/src/profiles.mjs";
import {
  checkReceipt,
  issueReceipt,
} from "../../packages/mach-verify/src/receipt.mjs";

const node = process.execPath;
const cli = fileURLToPath(
  new URL("../../packages/mach-verify/src/cli.mjs", import.meta.url),
);
const pass = "console.log('passed');";
const makeGate = (id, code = pass, args = []) => ({
  id,
  argv: [node, "-e", code, ...args],
  cwd: ".",
  timeoutMs: 5000,
});
const manifest = {
  version: 1,
  gates: ["base-ts", "base-go", "tests", "architecture", "unused"].map((id) =>
    makeGate(id),
  ),
};
const requirements = {
  version: 1,
  common: ["base-ts", "base-go"],
  profiles: { minimal: [], standard: ["tests"], strict: ["architecture"] },
};
const selection = (name, policy = requirements) => ({
  name,
  requirements: policy,
});

function temp(t) {
  const outer = mkdtempSync(join(tmpdir(), "mach-profile-"));
  t.after(() => rmSync(outer, { recursive: true, force: true }));
  return outer;
}

test("profiles accumulate required gates while honoring command manifest order", () => {
  const ids = (name) =>
    planFor(manifest, selection(name)).manifest.gates.map(({ id }) => id);
  assert.deepEqual(ids("minimal"), ["base-ts", "base-go"]);
  assert.deepEqual(ids("standard"), ["base-ts", "base-go", "tests"]);
  assert.deepEqual(ids("strict"), [
    "base-ts",
    "base-go",
    "tests",
    "architecture",
  ]);
  assert.throws(() => ids("anything"), /Unknown Mach Verify profile/);
  assert.throws(
    () =>
      planFor(
        manifest,
        selection("strict", {
          ...requirements,
          profiles: { ...requirements.profiles, strict: ["tests"] },
        }),
      ),
    /unique valid gate IDs/,
  );
  assert.throws(
    () =>
      planFor(
        manifest,
        selection("minimal", {
          ...requirements,
          profiles: { ...requirements.profiles, strict: [] },
        }),
      ),
    /cannot be empty/,
  );
});

test("missing gate and incomplete flags fail before any command executes", (t) => {
  const root = temp(t);
  const marker = join(root, "side-effect");
  const planFile = join(root, "plan.json");
  const requirementsFile = join(root, "requirements.json");
  writeFileSync(
    planFile,
    JSON.stringify({
      version: 1,
      gates: [
        makeGate(
          "base-ts",
          "require('node:fs').writeFileSync(process.argv[1], 'ran')",
          [marker],
        ),
        makeGate("tests"),
        makeGate("architecture"),
      ],
    }),
  );
  writeFileSync(requirementsFile, JSON.stringify(requirements));

  const run = (...extra) =>
    spawnSync(node, [cli, "--root", root, "--gates", planFile, ...extra], {
      encoding: "utf8",
    });
  const missing = run(
    "--profile",
    "strict",
    "--requirements",
    requirementsFile,
  );
  assert.equal(missing.status, 2);
  assert.equal(missing.stdout, "");
  assert.match(missing.stderr, /missing required gates: base-go/);
  const flags = run("--profile", "strict");
  assert.equal(flags.status, 2);
  assert.match(flags.stderr, /must be supplied together/);
  assert.equal(existsSync(marker), false);
});

test("profile receipts are bound to policy, gate plan and successful complete results", async (t) => {
  const root = join(temp(t), "repo");
  mkdirSync(root);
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
  writeFileSync(join(root, "feature.txt"), "sample\n");
  git("add", "feature.txt");
  git("commit", "-qm", "fixture");
  const head = git("rev-parse", "HEAD");

  const strict = selection("strict");
  const receipt = await issueReceipt(root, manifest, head, strict);
  const checked = checkReceipt(root, manifest, head, receipt, strict);
  assert.equal(checked.status, "verified");
  assert.equal(checked.gateCount, 4);
  assert.equal(checked.profile.name, "strict");
  assert.equal(checked.profile.policyDigest, receipt.profile.policyDigest);
  assert.throws(
    () => checkReceipt(root, manifest, head, receipt, selection("standard")),
    /profile or requirements changed/,
  );
  assert.throws(
    () => checkReceipt(root, manifest, head, receipt),
    /profile or requirements changed/,
  );
  const revised = {
    ...requirements,
    profiles: { ...requirements.profiles, standard: ["tests", "unused"] },
  };
  const minimalReceipt = await issueReceipt(
    root,
    manifest,
    head,
    selection("minimal"),
  );
  assert.throws(
    () =>
      checkReceipt(
        root,
        manifest,
        head,
        minimalReceipt,
        selection("minimal", revised),
      ),
    /profile or requirements changed/,
  );

  const changedPlan = {
    ...manifest,
    gates: manifest.gates.map((g) =>
      g.id === "tests" ? { ...g, timeoutMs: 6000 } : g,
    ),
  };
  assert.throws(
    () => checkReceipt(root, changedPlan, head, receipt, strict),
    /configuration changed/,
  );
  const partial = structuredClone(receipt);
  partial.report.gates.pop();
  assert.throws(
    () => checkReceipt(root, manifest, head, partial, strict),
    /complete passing report/,
  );

  const failingPlan = {
    ...manifest,
    gates: manifest.gates.map((g) =>
      g.id === "architecture" ? makeGate(g.id, "process.exit(4)") : g,
    ),
  };
  const failed = await issueReceipt(root, failingPlan, head, strict);
  assert.equal(failed.report.status, "failed");
  assert.throws(
    () => checkReceipt(root, failingPlan, head, failed, strict),
    /complete passing report/,
  );
});
