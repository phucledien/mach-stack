import { isolatedManifest, isolationProfile } from "./isolated-gates.ts";
import { authorizeProtectedChanges } from "./protected-ownership.ts";
import type { GateManifest } from "./gate-manifest.ts";
import type { IsolationProfile } from "./isolated-gates.ts";

const hex = /^[0-9a-f]{64}(?![\s\S])/;
const oid = /^(?:[0-9a-f]{40}|[0-9a-f]{64})(?![\s\S])/;
const identity = /^[a-z0-9][a-z0-9-]{0,63}(?:\/[a-z0-9][a-z0-9-]{0,63})?(?![\s\S])/;
const imageId = /^sha256:[0-9a-f]{64}(?![\s\S])/;
const MAX_JSON = 2 * 1024 * 1024;
const MAX_NODES = 32768;
export const EVIDENCE_DOMAIN = "mach/trusted-verification/v1\0";

function record(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}
function matches(value: unknown, pattern: RegExp): value is string {
  return typeof value === "string" && pattern.test(value);
}

// Canonical encoding for bounded JSON-derived data: sorted object keys, ordered
// arrays, safe integer numbers. This is a versioned Mach encoding, not JCS.
export function canonicalEvidenceJson(value: unknown): string {
  let size = 0, nodes = 0;
  function emit(text: string): string {
    size += text.length;
    if (size > MAX_JSON) throw new Error("Evidence JSON size limit exceeded");
    return text;
  }
  function visit(input: unknown, depth: number): string {
    if (++nodes > MAX_NODES || depth > 16) throw new Error("Evidence JSON complexity limit exceeded");
    if (input === null || typeof input === "boolean" ||
        (typeof input === "number" && Number.isSafeInteger(input))) return emit(JSON.stringify(input));
    if (typeof input === "string" && input.length <= 262144) return emit(JSON.stringify(input));
    if (Array.isArray(input)) {
      if (input.length > MAX_NODES || Object.keys(input).length !== input.length) throw new Error("Invalid evidence array");
      const items: string[] = [];
      const values: unknown[] = input;
      for (let i = 0; i < values.length; i++) {
        if (!Object.hasOwn(values, i)) throw new Error("Sparse evidence array");
        items.push(visit(values[i], depth + 1));
      }
      emit("[]"); emit(",".repeat(Math.max(0, items.length - 1)));
      return "[" + items.join(",") + "]";
    }
    if (input !== null && typeof input === "object" &&
        (Object.getPrototypeOf(input) === Object.prototype || Object.getPrototypeOf(input) === null)) {
      const obj = input as Record<string, unknown>;
      const keys = Object.keys(obj).sort();
      if (keys.length > MAX_NODES) throw new Error("Evidence object too large");
      const items: string[] = [];
      for (const key of keys) {
        if (key.length > 1024) throw new Error("Evidence key too long");
        items.push(emit(JSON.stringify(key)) + emit(":") + visit(obj[key], depth + 1));
      }
      emit("{}"); emit(",".repeat(Math.max(0, items.length - 1)));
      return "{" + items.join(",") + "}";
    }
    throw new Error("Expected bounded JSON evidence data");
  }
  return visit(value, 0);
}

type Contract = Readonly<{
  version: 1; project: string; ownershipPolicy: unknown; policyDigest: string;
  requirementsDigest: string; acceptanceDigest: string; capabilitiesDigest: string;
  requiredManifest: GateManifest; image: string; profile: IsolationProfile;
}>;
export type TrustedEvidencePayload = Readonly<{
  version: 1; kind: "mach-trusted-verification"; result: "passed";
  project: string; base: string; head: string; tree: string;
  verifierRevision: string; keyId: string; requestId: string;
  policyRevision: string; ownershipPolicyDigest: string; approvalsDigest: string;
  requiredPlanDigest: string; activeContractDigest: string; targetContractDigest: string;
  transitionIdentity: null; image: string; profile: IsolationProfile;
  gates: readonly Readonly<{ id: string; status: "passed"; exitCode: 0; signal: null }>[];
}>;
export type TrustedEvidence = Readonly<{ payload: TrustedEvidencePayload; signature: string }>;

function contractOf(value: unknown, project: string): Contract {
  if (!record(value, ["version", "project", "ownershipPolicy", "policyDigest", "requirementsDigest",
      "acceptanceDigest", "capabilitiesDigest", "requiredManifest", "image", "profile"]) ||
      value.version !== 1 || value.project !== project || !matches(value.policyDigest, hex) ||
      !matches(value.requirementsDigest, hex) || !matches(value.acceptanceDigest, hex) ||
      !matches(value.capabilitiesDigest, hex) || !matches(value.image, imageId) ||
      typeof value.profile !== "string") throw new Error("Invalid independent contract");
  return {
    version: 1, project, ownershipPolicy: value.ownershipPolicy, policyDigest: value.policyDigest,
    requirementsDigest: value.requirementsDigest, acceptanceDigest: value.acceptanceDigest,
    capabilitiesDigest: value.capabilitiesDigest, requiredManifest: isolatedManifest(value.requiredManifest),
    image: value.image, profile: isolationProfile(value.profile),
  };
}

export function prepareTrustedEvidence(input: unknown, digest: (text: string) => string, keyId: string) {
  // Snapshot data before execution. No references to caller-mutable objects.
  const value: unknown = JSON.parse(canonicalEvidenceJson(input));
  if (!record(value, ["version", "project", "base", "head", "tree", "verifierRevision",
      "requestId", "activeContract", "targetContract", "transitionIdentity", "approvals"]) ||
      value.version !== 1 || !matches(value.project, identity) || !matches(value.base, oid) ||
      !matches(value.head, oid) || !matches(value.tree, oid) ||
      value.base.length !== value.head.length || value.head.length !== value.tree.length ||
      !matches(value.verifierRevision, oid) || !matches(value.requestId, hex) ||
      !matches(keyId, hex) || !Array.isArray(value.approvals) || value.approvals.length > 256) {
    throw new Error("Invalid independent evidence context");
  }
  const active = contractOf(value.activeContract, value.project);
  const target = contractOf(value.targetContract, value.project);
  const activeBytes = canonicalEvidenceJson(active), targetBytes = canonicalEvidenceJson(target);
  if (activeBytes !== targetBytes || value.transitionIdentity !== null) {
    throw new Error("Unsupported contract transition");
  }
  const policy = authorizeProtectedChanges(active.ownershipPolicy, value.base, value.base, "", []);
  if (policy.project !== value.project) throw new Error("Ownership project mismatch");
  const payload: TrustedEvidencePayload = {
    version: 1, kind: "mach-trusted-verification", result: "passed",
    project: value.project, base: value.base, head: value.head, tree: value.tree,
    verifierRevision: value.verifierRevision, keyId, requestId: value.requestId,
    policyRevision: policy.policyRevision,
    ownershipPolicyDigest: digest(canonicalEvidenceJson(active.ownershipPolicy)),
    approvalsDigest: digest(canonicalEvidenceJson(value.approvals)),
    requiredPlanDigest: digest(canonicalEvidenceJson(active.requiredManifest)),
    activeContractDigest: digest(activeBytes), targetContractDigest: digest(targetBytes),
    transitionIdentity: null, image: active.image, profile: active.profile,
    gates: active.requiredManifest.gates.map(g => ({ id: g.id, status: "passed", exitCode: 0, signal: null })),
  };
  return { payload, active, approvals: value.approvals as unknown[] };
}

export function evidenceSignatureInput(evidence: unknown, expected: TrustedEvidencePayload): string {
  if (!record(evidence, ["payload", "signature"]) || !matches(evidence.signature, /^[0-9a-f]{128}(?![\s\S])/)) {
    throw new Error("Invalid signed evidence envelope");
  }
  if (canonicalEvidenceJson(evidence.payload) !== canonicalEvidenceJson(expected)) {
    throw new Error("Evidence does not match independent expected context");
  }
  return evidence.signature;
}
