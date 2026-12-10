import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { verifyTrustedEvidence, issueTrustedEvidence } from "../../packages/mach-verify/src/wiring.ts";
import { canonicalEvidenceJson } from "../../packages/mach-verify/src/domain/trusted-evidence.ts";

const sha = (s) => createHash("sha256").update(s).digest("hex");
const base = "a".repeat(40), head = "b".repeat(40), tree = "c".repeat(40);
const contract = { version: 1, project: "acme/app", ownershipPolicy: {
  version: 1, project: "acme/app", revision: base, rules: [{ path: "specs", kind: "tree", owner: "acme/security" }],
}, policyDigest: sha("policy"), requirementsDigest: sha("requirements"), acceptanceDigest: sha("acceptance"),
capabilitiesDigest: sha("none"), image: "sha256:" + sha("image"), profile: "plain-v1",
requiredManifest: { version: 1, gates: [
  { id: "build", argv: ["sh", "-c", "true"], cwd: ".", timeoutMs: 1000 },
  { id: "test", argv: ["sh", "-c", "true"], cwd: ".", timeoutMs: 1000 },
] } };
const context = { version: 1, project: "acme/app", base, head, tree, verifierRevision: "d".repeat(40),
  requestId: sha("challenge"), activeContract: contract, targetContract: structuredClone(contract),
  transitionIdentity: null, approvals: [] };
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const keyId = createHash("sha256").update(publicKey.export({ type: "spki", format: "der" })).digest("hex");

// Independent test encoding and payload construction, not the production issuer.
function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
  return JSON.stringify(value);
}
const payload = { version: 1, kind: "mach-trusted-verification", result: "passed",
  project: context.project, base, head, tree, verifierRevision: context.verifierRevision,
  requestId: context.requestId, keyId, policyRevision: base,
  ownershipPolicyDigest: sha(canonical(contract.ownershipPolicy)), approvalsDigest: sha("[]"),
  requiredPlanDigest: sha(canonical(contract.requiredManifest)), activeContractDigest: sha(canonical(contract)),
  targetContractDigest: sha(canonical(contract)), transitionIdentity: null,
  image: contract.image, profile: contract.profile,
  gates: contract.requiredManifest.gates.map(g => ({ id: g.id, status: "passed", exitCode: 0, signal: null })),
};
function envelope(p = payload, key = privateKey) {
  return { payload: p, signature: sign(null, Buffer.from("mach/trusted-verification/v1\0" + canonical(p)), key).toString("hex") };
}

test("independently encoded Ed25519 evidence matches exact trusted context", () => {
  assert.deepEqual(verifyTrustedEvidence(context, envelope(), publicKey), payload);
  const reordered = Object.fromEntries(Object.entries(payload).reverse());
  assert.deepEqual(verifyTrustedEvidence(context, envelope(reordered), publicKey), payload);
  assert.equal(canonicalEvidenceJson(contract), canonical(contract));
});
test("changed expected context invalidates evidence even with correct signature", () => {
  for (const field of ["base", "head", "tree", "verifierRevision", "requestId"]) {
    const changed = structuredClone(context);
    changed[field] = "e".repeat(context[field].length);
    assert.throws(() => verifyTrustedEvidence(changed, envelope(), publicKey));
  }
  for (const field of ["policyDigest", "requirementsDigest", "acceptanceDigest", "capabilitiesDigest", "image", "profile"]) {
    const changed = structuredClone(context);
    const value = field === "image" ? "sha256:" + sha("new image") : field === "profile" ? "go-backend-v1" : sha("new");
    changed.activeContract[field] = value; changed.targetContract[field] = value;
    assert.throws(() => verifyTrustedEvidence(changed, envelope(), publicKey));
  }
  const changed = structuredClone(context);
  changed.activeContract.ownershipPolicy.rules.push({ path: "other", kind: "file", owner: "local/owner" });
  changed.targetContract = structuredClone(changed.activeContract);
  assert.throws(() => verifyTrustedEvidence(changed, envelope(), publicKey));
  const plan = structuredClone(context);
  plan.activeContract.requiredManifest.gates[0].argv = ["sh", "-c", "false"];
  plan.targetContract = structuredClone(plan.activeContract);
  assert.throws(() => verifyTrustedEvidence(plan, envelope(), publicKey));
  assert.throws(() => verifyTrustedEvidence({ ...context, approvals: [{ owner: "other" }] }, envelope(), publicKey));
});
test("malformed, forged and even validly signed incomplete gate payloads are rejected", () => {
  const other = generateKeyPairSync("ed25519");
  assert.throws(() => verifyTrustedEvidence(context, envelope(), other.publicKey));
  assert.throws(() => verifyTrustedEvidence(context, envelope(payload, other.privateKey), publicKey), /signature/);
  assert.throws(() => verifyTrustedEvidence(context, { ...envelope(), signature: "0".repeat(128) }, publicKey), /signature/);
  assert.throws(() => verifyTrustedEvidence(context, { ...envelope(), signature: "A".repeat(128) }, publicKey));
  assert.throws(() => verifyTrustedEvidence(context, { ...envelope(), publicKey: "untrusted" }, publicKey));
  for (const mutate of [
    p => p.gates.pop(), p => p.gates.reverse(), p => { p.gates[0].id = "fake"; },
    p => { p.gates[0].exitCode = 1; }, p => { p.gates[0].status = "skipped"; },
    p => { p.gates[0].signal = "SIGTERM"; }, p => { p.result = "failed"; },
    p => { p.transitionIdentity = sha("unauthorized"); }, p => { p.activeContractDigest = sha("fake"); },
    p => { p.extra = true; },
  ]) {
    const changed = structuredClone(payload); mutate(changed);
    assert.throws(() => verifyTrustedEvidence(context, envelope(changed), publicKey));
  }
  const modified = envelope(); modified.payload = { ...payload, tree: "f".repeat(40) };
  assert.throws(() => verifyTrustedEvidence(context, modified, publicKey));
  const wrongKind = generateKeyPairSync("x25519");
  assert.throws(() => verifyTrustedEvidence(context, envelope(), wrongKind.publicKey), /Ed25519/);
});
test("unsupported transitions fail before execution, and malformed JSON is bounded", () => {
  const changed = structuredClone(context);
  changed.targetContract.policyDigest = sha("changed policy");
  for (const input of [changed, { ...context, transitionIdentity: sha("transition") }]) {
    assert.throws(() => verifyTrustedEvidence(input, envelope(), publicKey), /Unsupported contract transition/);
    assert.throws(() => issueTrustedEvidence(input, {}, privateKey), /Unsupported contract transition/);
  }
  for (const bad of [undefined, NaN, 1.2, new Date(), new Array(2), { x: undefined }, "x".repeat(262145)]) {
    assert.throws(() => canonicalEvidenceJson(bad));
  }
  const cyclic = {}; cyclic.self = cyclic;
  assert.throws(() => canonicalEvidenceJson(cyclic));
  assert.throws(() => canonicalEvidenceJson(Array(12).fill("x".repeat(262144))));
  assert.throws(() => verifyTrustedEvidence({ ...context, report: { status: "passed" } }, envelope(), publicKey));
  assert.throws(() => issueTrustedEvidence(context, {}, publicKey), /private key/);
});
