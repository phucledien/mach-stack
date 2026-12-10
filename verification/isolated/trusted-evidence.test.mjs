import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { issueTrustedEvidence, verifyTrustedEvidence } from "../../packages/mach-verify/src/wiring.ts";

test("real Docker: trusted host issues only after complete isolated success", { timeout: 180000 }, t => {
  const root = mkdtempSync(join(tmpdir(), "mach-evidence-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const work = join(root, "work"), repository = join(root, "objects.git"), workspaceParent = join(root, "stage");
  mkdirSync(work); mkdirSync(workspaceParent);
  const executable = name => execFileSync("which", [name], { encoding: "utf8" }).trim();
  const infrastructure = { repository, workspaceParent, gitExecutable: executable("git"), dockerExecutable: executable("docker") };
  const git = (...args) => execFileSync(infrastructure.gitExecutable, args, { cwd: work, encoding: "utf8" }).trim();
  git("init", "-q"); git("config", "user.name", "Fixture"); git("config", "user.email", "fixture@example.invalid");
  const commit = message => { git("add", "-A"); git("-c", "commit.gpgsign=false", "commit", "-qm", message); return git("rev-parse", "HEAD"); };
  writeFileSync(join(work, "spec.json"), "{}");
  writeFileSync(join(work, "value"), "good");
  const base = commit("base");
  writeFileSync(join(work, "value"), "bad");
  const bad = commit("bad behavior");
  writeFileSync(join(work, "value"), "good");
  writeFileSync(join(work, "ordinary"), "implementation-only");
  const good = commit("fixed");
  writeFileSync(join(work, "spec.json"), '{"changed":true}');
  const protectedHead = commit("protected change");
  git("clone", "-q", "--bare", work, repository);
  const sha = value => createHash("sha256").update(value).digest("hex");
  const image = process.env.MACH_ISOLATION_TEST_IMAGE;
  assert.match(image ?? "", /^sha256:[a-f0-9]{64}$/);
  const contract = { version: 1, project: "acme/app", ownershipPolicy: {
    version: 1, project: "acme/app", revision: base, rules: [{ path: "spec.json", kind: "file", owner: "acme/security" }],
  }, policyDigest: sha("policy"), requirementsDigest: sha("requirements"), acceptanceDigest: sha("acceptance"),
  capabilitiesDigest: sha("none"), image, profile: "plain-v1",
  requiredManifest: { version: 1, gates: [
    { id: "check", argv: ["sh", "-ec", 'test "$(cat value)" = good'], cwd: ".", timeoutMs: 30000 },
    { id: "other", argv: ["sh", "-ec", "test -f spec.json"], cwd: ".", timeoutMs: 30000 },
  ] } };
  const context = (head, approvals = []) => ({ version: 1, project: "acme/app", base, head,
    tree: git("rev-parse", head + "^{tree}"), verifierRevision: base, requestId: randomBytes(32).toString("hex"),
    activeContract: contract, targetContract: structuredClone(contract), transitionIdentity: null, approvals });
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const expected = context(good);
  const issued = issueTrustedEvidence(expected, infrastructure, privateKey);
  assert.equal(issued.status, "issued");
  assert.deepEqual(verifyTrustedEvidence(expected, issued.evidence, publicKey).gates.map(g => g.id), ["check", "other"]);
  assert.deepEqual(readdirSync(workspaceParent), []);
  const failed = issueTrustedEvidence(context(bad), infrastructure, privateKey);
  assert.equal(failed.status, "not-issued");
  assert.equal(failed.observation.report.status, "failed");
  assert.equal("evidence" in failed, false);
  const denied = issueTrustedEvidence(context(protectedHead), infrastructure, privateKey);
  assert.equal(denied.status, "not-issued");
  assert.equal(denied.observation.status, "denied");
  const approval = { version: 1, project: "acme/app", policyRevision: base, base, head: protectedHead,
    owner: "acme/security", paths: ["spec.json"] };
  assert.throws(() => issueTrustedEvidence(context(protectedHead, [approval]), infrastructure, privateKey), /contract transition/);
  assert.throws(() => issueTrustedEvidence({ ...expected, tree: "a".repeat(40) }, infrastructure, privateKey), /expected tree/);
  assert.throws(() => verifyTrustedEvidence(context(good), issued.evidence, publicKey));
  assert.deepEqual(readdirSync(workspaceParent), []);
});
