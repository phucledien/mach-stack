import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runIsolatedRequiredGates, issueTrustedEvidence, verifyTrustedEvidence, registerMergeRequest, consumeMergeEligibility, registerHeadBoundRequest, consumeHeadBoundAuthorization } from "../../packages/mach-verify/src/wiring.ts";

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

test("real Docker: trusted host issues only after complete isolated success", { timeout: 180000 }, async t => {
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
  const ledger = join(root, "ledger");
  mkdirSync(ledger, { mode: 0o700 });
  const target = { repository: expected.project, repositoryId: 123, pullNumber: 7, baseRef: "main" };
  registerMergeRequest(ledger, target, expected, publicKey, 120_000);
  const issued = issueTrustedEvidence(expected, infrastructure, privateKey);
  assert.equal(issued.status, "issued");
  assert.deepEqual(verifyTrustedEvidence(expected, issued.evidence, publicKey).gates.map(g => g.id), ["check", "other"]);
  // Provider observation is a fixture, not a real GitHub call. Use real Git
  // merge commit identity and tree to exercise P4c -> P4d1 end to end.
  git("checkout", "-q", "--detach", base);
  git("merge", "--no-ff", "--no-edit", good);
  const mergeCommit = git("rev-parse", "HEAD");
  const mergeTree = git("rev-parse", "HEAD^{tree}");
  const mergeParents = git("show", "-s", "--format=%P", "HEAD").split(" ");
  const observe = async () => ({ target, headRepositoryId: 123, state: "open", draft: false,
    mergeable: true, reviewsSatisfied: true, base, currentBase: base, head: good, headTree: expected.tree,
    mergeCommit, mergeTree, mergeParents });
  assert.equal((await consumeMergeEligibility(ledger, target, expected, issued.evidence, publicKey, observe)).status, "eligible-at-observation");
  await assert.rejects(consumeMergeEligibility(ledger, target, expected, issued.evidence, publicKey, observe), /EEXIST/);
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
  // P4d2c.4: cross the real isolation/signature -> v2 authorization
  // boundary. Provider observation remains a fixture, not live GitHub.
  const v2Ledger=join(root,"head-v2-ledger");mkdirSync(v2Ledger,{mode:0o700});
  const v2Policy={version:2,protocol:"head-bound-v2",verifierAppId:456,mergerAppId:567,
    reviewerIds:[789],minimumReviews:1,protectionDigest:sha("fixture-protection"),
    requiredChecks:[{context:"verify",appId:15368},{context:"mach/trusted-evidence-head-v2",appId:456}]};
  const template=(revision)=>{const {requestId:unused,...value}=context(revision);return value;};
  const valid=await registerHeadBoundRequest(v2Ledger,target,template(good),v2Policy,publicKey,120000);
  const v2Issued=issueTrustedEvidence(valid.expected,infrastructure,privateKey);
  assert.equal(v2Issued.status,"issued");
  const v2Load=async()=>({expected:valid.expected,publicKey,policy:v2Policy});
  const v2Observe=async()=>({observation:await observe(),protectionDigest:v2Policy.protectionDigest});
  // Old v1 envelope cannot satisfy the new challenge.
  await assert.rejects(consumeHeadBoundAuthorization(v2Ledger,target,issued.evidence,v2Load,v2Observe));
  assert.equal((await consumeHeadBoundAuthorization(v2Ledger,target,v2Issued.evidence,v2Load,v2Observe)).status,"head-claimed-at-observation");
  const invalid=await registerHeadBoundRequest(v2Ledger,{...target,pullNumber:8},template(bad),v2Policy,publicKey,120000);
  const v2Failed=issueTrustedEvidence(invalid.expected,infrastructure,privateKey);
  assert.equal(v2Failed.status,"not-issued");assert.equal(v2Failed.observation.report.status,"failed");
  assert.equal("evidence" in v2Failed,false);
  await assert.rejects(consumeHeadBoundAuthorization(v2Ledger,{...target,pullNumber:8},v2Issued.evidence,
    async()=>({expected:invalid.expected,publicKey,policy:v2Policy}),v2Observe));
  assert.equal(readdirSync(v2Ledger).some(n=>n.includes(invalid.registration.requestId)&&n.endsWith(".consumed.json")),false);
  assert.deepEqual(readdirSync(workspaceParent), []);
});
