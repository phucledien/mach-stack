import { createHash } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, openSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { canonicalEvidenceJson, prepareTrustedEvidence } from "../../domain/trusted-evidence.ts";
import type { TrustedEvidencePayload } from "../../domain/trusted-evidence.ts";
import { assertMergeContext, assertMergeRegistration, MAX_MERGE_TTL_MS, normalizeMergeRegistration,
  normalizeMergeTarget, validateMergeObservation } from "../../domain/merge-eligibility.ts";
import type { MergeObservation, MergeRegistration, MergeTarget } from "../../domain/merge-eligibility.ts";
import { verifyTrustedEvidence } from "./trusted-evidence.ts";

export type MergeObserver = (target: MergeTarget) => Promise<unknown>;
export type MergeEligibility = Readonly<{
  status: "eligible-at-observation"; requestId: string; contextDigest: string;
  activeContractDigest: string; targetContractDigest: string; transitionIdentity: null;
  observed: MergeObservation; consumedAtMs: number; expiresAtMs: number;
}>;

const sha = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
function keyIdentity(key: KeyObject): string {
  if (key.type !== "public" || key.asymmetricKeyType !== "ed25519") throw new Error("Expected pinned Ed25519 public key");
  return createHash("sha256").update(key.export({ type: "spki", format: "der" })).digest("hex");
}

function ledgerRoot(directory: string): string {
  if (process.platform !== "linux" || !path.isAbsolute(directory)) throw new Error("Expected absolute trusted Linux ledger directory");
  const uid = process.getuid?.();
  const stat = lstatSync(directory);
  if (uid === undefined || !stat.isDirectory() || stat.isSymbolicLink() || stat.uid !== uid ||
      (stat.mode & 0o777) !== 0o700 || realpathSync(directory) !== path.resolve(directory)) {
    throw new Error("Expected private authority-owned ledger directory");
  }
  return path.resolve(directory);
}
function ledgerFile(root: string, requestId: string, suffix: "registered" | "consumed"): string {
  if (!/^[0-9a-f]{64}(?![\s\S])/.test(requestId)) throw new Error("Invalid request challenge");
  return path.join(root, requestId + "." + suffix + ".json");
}
function writeOnce(root: string, file: string, value: unknown): void {
  const fd = openSync(file, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
  try {
    writeFileSync(fd, canonicalEvidenceJson(value) + "\n", "utf8");
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  // Durable directory entry. Never remove or retry a partially written record.
  const dir = openSync(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try { fsyncSync(dir); } finally { closeSync(dir); }
}
function readRegistration(file: string): unknown {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.uid !== process.getuid?.() || (stat.mode & 0o777) !== 0o600 ||
        stat.nlink !== 1 || stat.size <= 0 || stat.size > 8192) {
      throw new Error("Invalid durable registration file");
    }
    const text = readFileSync(fd, "utf8");
    const value: unknown = JSON.parse(text);
    if (canonicalEvidenceJson(value) + "\n" !== text) throw new Error("Noncanonical durable registration");
    return value;
  } finally {
    closeSync(fd);
  }
}

/** Register independently chosen context before verification. The authority
 * creates the random challenge in expected, stores it once and never recycles it.
 */
export function registerMergeRequest(directory: string, targetInput: unknown, expected: unknown,
    publicKey: KeyObject, ttlMs: number): MergeRegistration {
  const root = ledgerRoot(directory);
  const target = normalizeMergeTarget(targetInput);
  const { payload } = prepareTrustedEvidence(expected, sha, keyIdentity(publicKey));
  assertMergeContext(target, payload);
  if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0 || ttlMs > MAX_MERGE_TTL_MS) throw new Error("Invalid merge request lifetime");
  const now = Date.now();
  const registration = normalizeMergeRegistration({
    version: 1, target, requestId: payload.requestId, keyId: payload.keyId,
    contextDigest: sha(canonicalEvidenceJson(payload)), issuedAtMs: now, expiresAtMs: now + ttlMs,
  });
  writeOnce(root, ledgerFile(root, payload.requestId, "registered"), registration);
  return registration;
}

/** Independent controller only. expected, active key and observer must come
 * from authority, not the candidate. No provider write or merge is performed.
 */
export async function consumeMergeEligibility(directory: string, targetInput: unknown, expected: unknown,
    evidence: unknown, currentPublicKey: KeyObject, observeCurrent: MergeObserver): Promise<MergeEligibility> {
  const root = ledgerRoot(directory);
  const target = normalizeMergeTarget(targetInput);
  const payload = verifyTrustedEvidence(expected, evidence, currentPublicKey);
  assertMergeContext(target, payload);
  const contextDigest = sha(canonicalEvidenceJson(payload));
  const registrationPath = ledgerFile(root, payload.requestId, "registered");
  const registration = assertMergeRegistration(readRegistration(registrationPath), target, payload, contextDigest, Date.now());
  const observed = validateMergeObservation(await observeCurrent(target), target, payload);
  const now = Date.now();
  // Recheck expiry and exact registration after the potentially slow provider read.
  const current = assertMergeRegistration(readRegistration(registrationPath), target, payload, contextDigest, now);
  if (canonicalEvidenceJson(registration) !== canonicalEvidenceJson(current)) throw new Error("Merge registration changed");
  const result: MergeEligibility = Object.freeze({
    status: "eligible-at-observation", requestId: payload.requestId, contextDigest,
    activeContractDigest: payload.activeContractDigest, targetContractDigest: payload.targetContractDigest,
    transitionIdentity: null, observed, consumedAtMs: now, expiresAtMs: current.expiresAtMs,
  });
  // Exclusive durable create is the concurrency boundary. A crash after this
  // point burns the request; a retry must obtain new evidence and challenge.
  writeOnce(root, ledgerFile(root, payload.requestId, "consumed"), { version: 1, ...result });
  return result;
}

// Internal native coordination for the independently operated GitHub adapter.
// A stale lock after process death deliberately blocks writes until reconciled.
export async function withGitHubCheckLock<T>(directory: string, repositoryId: number, action: () => Promise<T>): Promise<T> {
  const root = ledgerRoot(directory);
  if (!Number.isSafeInteger(repositoryId) || repositoryId <= 0) throw new Error("Invalid repository ID");
  const file = path.join(root, "github-" + repositoryId + ".lock");
  writeOnce(root, file, { version: 1, repositoryId });
  try { return await action(); }
  finally {
    unlinkSync(file);
    const dir = openSync(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try { fsyncSync(dir); } finally { closeSync(dir); }
  }
}
function githubClaimPath(root: string, repositoryId: number, mergeCommit: string): string {
  if (!Number.isSafeInteger(repositoryId) || repositoryId <= 0 ||
      !/^[0-9a-f]{40}(?![\s\S])/.test(mergeCommit)) throw new Error("Invalid GitHub publication claim key");
  return path.join(root, "github-" + repositoryId + "-" + mergeCommit + ".claim.json");
}
export function recordGitHubPublicationClaim(directory: string, repositoryId: number, mergeCommit: string, claim: unknown): void {
  const root = ledgerRoot(directory);
  writeOnce(root, githubClaimPath(root, repositoryId, mergeCommit), claim);
}
export function readGitHubPublicationClaim(directory: string, repositoryId: number, mergeCommit: string): unknown {
  const root = ledgerRoot(directory);
  return readRegistration(githubClaimPath(root, repositoryId, mergeCommit));
}


/** Internal read of the exact consumed request. The caller holds the
 * repository lock and supplies a freshly verified evidence payload. */
export function readConsumedMergeEligibility(directory: string, target: MergeTarget,
    payload: TrustedEvidencePayload): MergeEligibility {
  const root = ledgerRoot(directory);
  const digest = sha(canonicalEvidenceJson(payload));
  const registration = assertMergeRegistration(readRegistration(ledgerFile(root, payload.requestId, "registered")),
    target, payload, digest, Date.now());
  const raw = readRegistration(ledgerFile(root, payload.requestId, "consumed"));
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid consumed merge request");
  const value = raw as Record<string, unknown>;
  if (typeof value.consumedAtMs !== "number" || !Number.isSafeInteger(value.consumedAtMs) ||
      value.consumedAtMs < registration.issuedAtMs || value.consumedAtMs >= registration.expiresAtMs ||
      value.consumedAtMs > Date.now()) throw new Error("Invalid consumed merge time");
  const observed = validateMergeObservation(value.observed, target, payload);
  const eligible: MergeEligibility = {
    status: "eligible-at-observation", requestId: payload.requestId, contextDigest: digest,
    activeContractDigest: payload.activeContractDigest, targetContractDigest: payload.targetContractDigest,
    transitionIdentity: null, observed, consumedAtMs: value.consumedAtMs, expiresAtMs: registration.expiresAtMs,
  };
  if (canonicalEvidenceJson(raw) !== canonicalEvidenceJson({ version: 1, ...eligible })) {
    throw new Error("Consumed merge request context mismatch");
  }
  return eligible;
}

/** One-shot disposable experiment. Never remove this marker automatically,
 * even after a confirmed merge. It survives a lost provider response. */
export function recordDisposableMergeAttempt(directory: string, repositoryId: number, attempt: unknown): void {
  const root = ledgerRoot(directory);
  if (!Number.isSafeInteger(repositoryId) || repositoryId <= 0) throw new Error("Invalid repository ID");
  writeOnce(root, path.join(root, "github-" + repositoryId + ".disposable-merge-attempt.json"), attempt);
}
