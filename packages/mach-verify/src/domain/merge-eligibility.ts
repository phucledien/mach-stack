import { canonicalEvidenceJson } from "./trusted-evidence.ts";
import type { TrustedEvidencePayload } from "./trusted-evidence.ts";

export type MergeTarget = Readonly<{
  repository: string; repositoryId: number; pullNumber: number; baseRef: string;
}>;
export type MergeObservation = Readonly<{
  target: MergeTarget; headRepositoryId: number; state: "open";
  draft: false; mergeable: true; reviewsSatisfied: true;
  base: string; currentBase: string; head: string; headTree: string;
  mergeCommit: string; mergeTree: string; mergeParents: readonly string[];
}>;
export type MergeRegistration = Readonly<{
  version: 1; target: MergeTarget; requestId: string; keyId: string;
  contextDigest: string; issuedAtMs: number; expiresAtMs: number;
}>;
export const MAX_MERGE_TTL_MS = 60 * 60 * 1000;
const hex = /^[0-9a-f]{64}(?![\s\S])/;
const oid = /^(?:[0-9a-f]{40}|[0-9a-f]{64})(?![\s\S])/;
const repositoryName = /^[a-z0-9][a-z0-9-]{0,63}\/[a-z0-9][a-z0-9-]{0,63}(?![\s\S])/;

function record(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}
function positive(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
function matches(value: unknown, regex: RegExp): value is string {
  return typeof value === "string" && regex.test(value);
}
function branchRef(value: unknown): value is string {
  return typeof value === "string" && value.length <= 128 && !value.includes("..") &&
    value.split("/").every(segment => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*(?![\s\S])/.test(segment) &&
      !segment.endsWith(".") && !segment.endsWith(".lock"));
}
function commit(value: unknown, width: number): value is string {
  return matches(value, oid) && value.length === width && /[1-9a-f]/.test(value);
}

export function normalizeMergeTarget(value: unknown): MergeTarget {
  if (!record(value, ["repository", "repositoryId", "pullNumber", "baseRef"]) ||
      !matches(value.repository, repositoryName) || !positive(value.repositoryId) ||
      !positive(value.pullNumber) || !branchRef(value.baseRef)) {
    throw new Error("Invalid independent merge target");
  }
  return Object.freeze({ repository: value.repository, repositoryId: value.repositoryId,
    pullNumber: value.pullNumber, baseRef: value.baseRef });
}

export function assertMergeContext(target: MergeTarget, payload: TrustedEvidencePayload): void {
  if (target.repository !== payload.project || payload.base === payload.head ||
      !commit(payload.base, 40) || !commit(payload.head, 40) || !commit(payload.tree, 40) ||
      payload.activeContractDigest !== payload.targetContractDigest || payload.transitionIdentity !== null) {
    throw new Error("Unsupported or mismatched merge context");
  }
}

export function normalizeMergeRegistration(value: unknown): MergeRegistration {
  if (!record(value, ["version", "target", "requestId", "keyId", "contextDigest", "issuedAtMs", "expiresAtMs"]) ||
      value.version !== 1 || !matches(value.requestId, hex) || !matches(value.keyId, hex) ||
      !matches(value.contextDigest, hex) || !positive(value.issuedAtMs) || !positive(value.expiresAtMs) ||
      value.expiresAtMs <= value.issuedAtMs || value.expiresAtMs - value.issuedAtMs > MAX_MERGE_TTL_MS) {
    throw new Error("Invalid merge request registration");
  }
  return { version: 1, target: normalizeMergeTarget(value.target), requestId: value.requestId,
    keyId: value.keyId, contextDigest: value.contextDigest, issuedAtMs: value.issuedAtMs, expiresAtMs: value.expiresAtMs };
}

export function assertMergeRegistration(value: unknown, target: MergeTarget, payload: TrustedEvidencePayload,
    contextDigest: string, now: number): MergeRegistration {
  const registration = normalizeMergeRegistration(value);
  if (!positive(now) || now < registration.issuedAtMs || now >= registration.expiresAtMs) {
    throw new Error("Merge request expired or clock invalid");
  }
  if (registration.requestId !== payload.requestId || registration.keyId !== payload.keyId ||
      registration.contextDigest !== contextDigest ||
      canonicalEvidenceJson(registration.target) !== canonicalEvidenceJson(target)) {
    throw new Error("Merge request context mismatch");
  }
  return registration;
}

// The port must be implemented by the independent controller, never the worker.
export function validateMergeObservation(value: unknown, target: MergeTarget,
    payload: TrustedEvidencePayload): MergeObservation {
  if (!record(value, ["target", "headRepositoryId", "state", "draft", "mergeable", "reviewsSatisfied",
      "base", "currentBase", "head", "headTree", "mergeCommit", "mergeTree", "mergeParents"]) ||
      canonicalEvidenceJson(normalizeMergeTarget(value.target)) !== canonicalEvidenceJson(target) ||
      value.headRepositoryId !== target.repositoryId || value.state !== "open" || value.draft !== false ||
      value.mergeable !== true || value.reviewsSatisfied !== true ||
      value.base !== payload.base || value.currentBase !== payload.base || value.head !== payload.head ||
      value.headTree !== payload.tree || value.mergeTree !== payload.tree || !commit(value.mergeCommit, 40) ||
      value.mergeCommit === payload.head || value.mergeCommit === payload.base ||
      !Array.isArray(value.mergeParents) || value.mergeParents.length !== 2 ||
      value.mergeParents[0] !== payload.base || value.mergeParents[1] !== payload.head) {
    throw new Error("Current PR is not eligible for the verified merge tree");
  }
  return Object.freeze({
    target, headRepositoryId: target.repositoryId, state: "open", draft: false, mergeable: true,
    reviewsSatisfied: true, base: payload.base, currentBase: payload.base, head: payload.head,
    headTree: payload.tree, mergeCommit: value.mergeCommit, mergeTree: payload.tree,
    mergeParents: Object.freeze([payload.base, payload.head]),
  });
}
