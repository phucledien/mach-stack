import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerMergeRequest, consumeMergeEligibility } from "../../packages/mach-verify/src/wiring.ts";
import { canonicalEvidenceJson, EVIDENCE_DOMAIN, prepareTrustedEvidence } from "../../packages/mach-verify/src/domain/trusted-evidence.ts";

// The new durable ledger is a Linux authority-host boundary; existing local
// verification must remain usable on other platforms. CI runs Linux.
const linuxTest = (name, fn) => test(name, { skip: process.platform !== "linux" ? "Linux ledger boundary" : false }, fn);
const sha = value => createHash("sha256").update(value).digest("hex");
const base = "a".repeat(40), head = "b".repeat(40), tree = "c".repeat(40);
const target = { repository: "acme/app", repositoryId: 123, pullNumber: 42, baseRef: "main" };
const contract = { version: 1, project: target.repository, ownershipPolicy: {
  version: 1, project: target.repository, revision: base, rules: [{ path: "specs", kind: "tree", owner: "acme/security" }],
}, policyDigest: sha("policy"), requirementsDigest: sha("requirements"), acceptanceDigest: sha("acceptance"),
capabilitiesDigest: sha("none"), image: "sha256:" + sha("image"), profile: "plain-v1",
requiredManifest: { version: 1, gates: [
  { id: "test", argv: ["sh", "-c", "true"], cwd: ".", timeoutMs: 1000 },
] } };
const expected = () => ({ version: 1, project: target.repository, base, head, tree, verifierRevision: "d".repeat(40),
  requestId: randomBytes(32).toString("hex"), activeContract: structuredClone(contract),
  targetContract: structuredClone(contract), transitionIdentity: null, approvals: [] });
const state = { target, headRepositoryId: target.repositoryId, state: "open", draft: false, mergeable: true,
  reviewsSatisfied: true, base, currentBase: base, head, headTree: tree,
  mergeCommit: "e".repeat(40), mergeTree: tree, mergeParents: [base, head] };
function envelope(context, keys) {
  const keyId = sha(keys.publicKey.export({ type: "spki", format: "der" }));
  const { payload } = prepareTrustedEvidence(context, sha, keyId);
  return { payload, signature: sign(null, Buffer.from(EVIDENCE_DOMAIN + canonicalEvidenceJson(payload)), keys.privateKey).toString("hex") };
}
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "mach-merge-"));
  chmodSync(root, 0o700);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const keys = generateKeyPairSync("ed25519");
  const context = expected();
  const evidence = envelope(context, keys);
  const register = (ttl = 60_000) => registerMergeRequest(root, target, context, keys.publicKey, ttl);
  const consume = (observer = async () => state, options = {}) => consumeMergeEligibility(root,
    options.target ?? target, options.context ?? context, options.evidence ?? evidence, options.key ?? keys.publicKey, observer);
  return { root, keys, context, evidence, register, consume };
}

linuxTest("one request is bound to one PR, exact verified merge tree and active key", async t => {
  const f = fixture(t);
  await assert.rejects(f.consume());
  const registration = f.register();
  assert.equal(registration.requestId, f.context.requestId);
  assert.equal(registration.expiresAtMs - registration.issuedAtMs, 60_000);
  assert.throws(() => f.register());
  const result = await f.consume(async requested => {
    assert.deepEqual(requested, target);
    return state;
  });
  assert.equal(result.status, "eligible-at-observation");
  assert.equal(result.observed.mergeTree, tree);
  assert.equal(result.activeContractDigest, result.targetContractDigest);
  assert.equal(result.transitionIdentity, null);
  assert.deepEqual(readdirSync(f.root).sort(), [f.context.requestId + ".consumed.json", f.context.requestId + ".registered.json"]);
  await assert.rejects(f.consume(), /EEXIST/);
});
linuxTest("stale or incomplete provider observations do not consume a valid request", async t => {
  const f = fixture(t); f.register();
  for (const update of [
    { target: { ...target, repositoryId: 124 } }, { target: { ...target, pullNumber: 43 } },
    { target: { ...target, baseRef: "other" } }, { headRepositoryId: 124 },
    { state: "closed" }, { draft: true }, { mergeable: null }, { mergeable: false },
    { reviewsSatisfied: false }, { base: "f".repeat(40) }, { currentBase: "f".repeat(40) },
    { head: "f".repeat(40) }, { headTree: "f".repeat(40) }, { mergeTree: "f".repeat(40) },
    { mergeCommit: head }, { mergeParents: [head, base] }, { mergeParents: [base, head, tree] },
    { extra: true },
  ]) await assert.rejects(f.consume(async () => ({ ...state, ...update })));
  await assert.rejects(f.consume(async () => { throw new Error("provider unavailable"); }));
  assert.deepEqual(readdirSync(f.root), [f.context.requestId + ".registered.json"]);
  assert.equal((await f.consume()).status, "eligible-at-observation");
});
linuxTest("signature, registered PR, current contract and active key must all match before reading provider", async t => {
  const f = fixture(t); f.register();
  let calls = 0;
  const observe = async () => { calls++; return state; };
  const other = generateKeyPairSync("ed25519");
  await assert.rejects(f.consume(observe, { key: other.publicKey }));
  await assert.rejects(f.consume(observe, { key: other.publicKey, evidence: envelope(f.context, other) }));
  await assert.rejects(f.consume(observe, { evidence: { ...f.evidence, signature: "0".repeat(128) } }));
  await assert.rejects(f.consume(observe, { target: { ...target, pullNumber: 99 } }));
  const changed = structuredClone(f.context);
  changed.activeContract.requirementsDigest = sha("new");
  changed.targetContract = structuredClone(changed.activeContract);
  await assert.rejects(f.consume(observe, { context: changed, evidence: envelope(changed, f.keys) }));
  await assert.rejects(f.consume(observe, { context: { ...f.context, transitionIdentity: sha("transition") } }));
  assert.equal(calls, 0);
  assert.equal((await f.consume(observe)).status, "eligible-at-observation");
});
linuxTest("expiry is checked both before and after provider observation; invalid clocks fail closed", async t => {
  const f = fixture(t);
  let now = 1_800_000_000_000;
  t.mock.method(Date, "now", () => now);
  f.register(1000);
  now -= 1;
  await assert.rejects(f.consume(), /clock invalid/);
  now += 2;
  await assert.rejects(f.consume(async () => { now += 1000; return state; }), /expired/);
  await assert.rejects(f.consume(), /expired/);
  assert.deepEqual(readdirSync(f.root), [f.context.requestId + ".registered.json"]);
});
linuxTest("corrupt registration, symlink or nonprivate ledger and partial spent file fail closed", async t => {
  const f = fixture(t); f.register();
  const file = join(f.root, f.context.requestId + ".registered.json");
  const originalDir = join(f.root, "linked");
  symlinkSync(f.root, originalDir);
  assert.throws(() => registerMergeRequest(originalDir, target, expected(), f.keys.publicKey, 1000));
  chmodSync(f.root, 0o755);
  await assert.rejects(f.consume(), /private/);
  chmodSync(f.root, 0o700);
  writeFileSync(join(f.root, f.context.requestId + ".consumed.json"), "", { mode: 0o600 });
  await assert.rejects(f.consume(), /EEXIST/);
  writeFileSync(file, "{", "utf8");
  await assert.rejects(f.consume());
  const other = join(f.root, "other");
  mkdirSync(other, { mode: 0o700 });
  symlinkSync(file, join(other, f.context.requestId + ".registered.json"));
  await assert.rejects(consumeMergeEligibility(other, target, f.context, f.evidence, f.keys.publicKey, async () => state));
});

linuxTest("two separate controllers sharing a durable ledger can consume only once, even after restart", async t => {
  const f = fixture(t); f.register();
  const moduleUrl = new URL("../../packages/mach-verify/src/wiring.ts", import.meta.url).href;
  const source = 'import { createPublicKey } from "node:crypto"; import { readFileSync } from "node:fs"; ' +
    'import { consumeMergeEligibility } from ' + JSON.stringify(moduleUrl) + '; ' +
    'const x=JSON.parse(readFileSync(0,"utf8")); try { await consumeMergeEligibility(x.root,x.target,x.context,x.evidence,createPublicKey(x.key),async()=>x.state); process.exitCode=0; } catch(e) { if(e.code!=="EEXIST"){console.error(e);process.exitCode=1;} else process.exitCode=23; }';
  const input = JSON.stringify({ root: f.root, target, context: f.context, evidence: f.evidence,
    key: f.keys.publicKey.export({ type: "spki", format: "pem" }), state });
  const run = () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", source], { stdio: ["pipe", "ignore", "pipe"] });
    let errors = "";
    child.stderr.on("data", chunk => { errors += chunk; });
    child.once("error", reject);
    child.once("close", code => code === 0 || code === 23 ? resolve(code) : reject(new Error(errors)));
    child.stdin.end(input);
  });
  assert.deepEqual((await Promise.all([run(), run()])).sort((a, b) => a - b), [0, 23]);
  assert.equal(await run(), 23);
});
