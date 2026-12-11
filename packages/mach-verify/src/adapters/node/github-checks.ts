import { createHash } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { canonicalEvidenceJson } from "../../domain/trusted-evidence.ts";
import { assertGitHubProtection, assertIndependentReviews, assertSameGitHubObservation, buildGitHubObservation,
  normalizeGitHubCheckPolicy, parseGitHubCommit, parseGitHubPull, parseGitHubRef,
  TRUSTED_CHECK_NAME, validatePublishedCheck, assertGitHubRepository, namedGitHubChecks,
  assertNoNamedGitHubStatuses, normalizeGitHubPublicationClaim, claimedGitHubCheck, assertRevokedGitHubCheck } from "../../domain/github-checks.ts";
import type { GitHubCheckPolicy } from "../../domain/github-checks.ts";
import { normalizeMergeTarget, validateMergeObservation } from "../../domain/merge-eligibility.ts";
import type { MergeObservation, MergeTarget } from "../../domain/merge-eligibility.ts";
import { consumeMergeEligibility, withGitHubCheckLock, recordGitHubPublicationClaim, readGitHubPublicationClaim } from "./merge-eligibility.ts";
import { verifyTrustedEvidence } from "./trusted-evidence.ts";

export type GitHubTokens = Readonly<{ readToken: string; checksToken: string }>;
export type CurrentEvidenceAuthority = Readonly<{ expected: unknown; publicKey: KeyObject }>;
export type GitHubCheckPublication = Readonly<{
  status: "published-at-observation"; checkId: number; mergeCommit: string; requestId: string;
}>;

const MAX_RESPONSE = 2 * 1024 * 1024;
function token(value: string): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_]{16,512}(?![\s\S])/.test(value)) throw new Error("Invalid GitHub credential");
  return value;
}
async function github(credential: string, endpoint: string, method: "GET" | "POST" | "PATCH" = "GET", body?: unknown): Promise<unknown> {
  // Endpoints are built only from validated target components and fixed paths.
  const response = await fetch("https://api.github.com" + endpoint, {
    method, redirect: "error", signal: AbortSignal.timeout(15_000),
    headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + credential,
      "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json",
      "Cache-Control": "no-cache, no-store" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (response.status !== (method === "POST" ? 201 : 200)) {
    await response.body?.cancel();
    throw new Error("GitHub operation rejected: HTTP " + response.status);
  }
  if (response.headers.get("link")?.includes('rel="next"')) {
    await response.body?.cancel();
    throw new Error("Incomplete paginated GitHub observation");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing GitHub response");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > MAX_RESPONSE) throw new Error("GitHub response exceeds bound");
      chunks.push(next.value);
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))) as unknown;
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
}
function repoPath(target: MergeTarget): string {
  return "/repos/" + target.repository;
}
async function observe(target: MergeTarget, policy: GitHubCheckPolicy, credential: string): Promise<MergeObservation> {
  const root = repoPath(target), pullPath = root + "/pulls/" + target.pullNumber;
  const refPath = root + "/git/ref/heads/" + target.baseRef.split("/").map(encodeURIComponent).join("/");
  const protectionPath = root + "/branches/" + encodeURIComponent(target.baseRef) + "/protection";
  assertGitHubProtection(await github(credential, protectionPath), policy);
  const pull = parseGitHubPull(await github(credential, pullPath), target);
  const currentBase = parseGitHubRef(await github(credential, refPath), target.baseRef);
  const head = parseGitHubCommit(await github(credential, root + "/git/commits/" + pull.head), pull.head);
  const merge = parseGitHubCommit(await github(credential, root + "/git/commits/" + pull.mergeCommit), pull.mergeCommit);
  assertIndependentReviews(await github(credential, pullPath + "/reviews?per_page=100"), pull, policy);
  assertSameGitHubObservation(pull, parseGitHubPull(await github(credential, pullPath), target));
  if (currentBase !== parseGitHubRef(await github(credential, refPath), target.baseRef)) throw new Error("GitHub base changed during observation");
  assertGitHubProtection(await github(credential, protectionPath), policy);
  return buildGitHubObservation(target, pull, currentBase, head, merge);
}

async function checkInventory(target: MergeTarget, commit: string, credential: string): Promise<Record<string, unknown>[]> {
  const path = repoPath(target) + "/commits/" + commit;
  const checks = namedGitHubChecks(await github(credential, path + "/check-runs?filter=all&per_page=100"), commit);
  assertNoNamedGitHubStatuses(await github(credential, path + "/statuses?per_page=100"));
  return checks;
}
async function assertUnusedCheckRevisions(target: MergeTarget, observed: MergeObservation, credential: string): Promise<void> {
  for (const commit of [observed.head, observed.mergeCommit]) {
    if ((await checkInventory(target, commit, credential)).length !== 0) {
      throw new Error("Existing trusted-check name on HEAD or merge revision; use a fresh candidate");
    }
  }
}

/** Candidate code cannot call this on an authority host. All inputs except
 * evidence come from the independent controller. No automatic merge.
 * Publication remains a disposable-repo integration boundary until P4d2b.
 */
export async function publishGitHubTrustedCheck(directory: string, targetInput: unknown, policyInput: unknown,
    tokens: GitHubTokens, evidence: unknown,
    loadCurrentAuthority: () => Promise<CurrentEvidenceAuthority>): Promise<GitHubCheckPublication> {
  const target = normalizeMergeTarget(targetInput);
  const policy = normalizeGitHubCheckPolicy(policyInput);
  const readToken = token(tokens.readToken), checksToken = token(tokens.checksToken);
  if (readToken === checksToken) throw new Error("Use separate GitHub read and check-write credentials");
  const signed: unknown = JSON.parse(canonicalEvidenceJson(evidence));
  return withGitHubCheckLock(directory, target.repositoryId, async () => {
    const initial = await loadCurrentAuthority();
    const eligible = await consumeMergeEligibility(directory, target, initial.expected, signed, initial.publicKey,
      current => observe(current, policy, readToken));
    // Never accept a previously computed eligibility from the caller. The
    // one-use request is already consumed; a failure burns the request.
    async function refresh(): Promise<void> {
      const authority = await loadCurrentAuthority();
      const payload = verifyTrustedEvidence(authority.expected, signed, authority.publicKey);
      const current = validateMergeObservation(await observe(target, policy, readToken), target, payload);
      assertSameGitHubObservation(eligible.observed, current);
      const latest = await loadCurrentAuthority();
      const latestPayload = verifyTrustedEvidence(latest.expected, signed, latest.publicKey);
      const contextDigest = createHash("sha256").update(canonicalEvidenceJson(latestPayload), "utf8").digest("hex");
      if (contextDigest !== eligible.contextDigest || payload.requestId !== eligible.requestId || Date.now() >= eligible.expiresAtMs ||
          Date.now() < eligible.consumedAtMs) throw new Error("GitHub publication request expired or clock invalid");
    }
    await refresh();
    await assertUnusedCheckRevisions(target, eligible.observed, readToken);
    const mergeCommit = eligible.observed.mergeCommit;
    const externalId = "mach:" + eligible.requestId + ":" + eligible.contextDigest;
    const root = repoPath(target) + "/check-runs";
    const claim = normalizeGitHubPublicationClaim({ version: 1, target, appId: policy.appId,
      head: eligible.observed.head, mergeCommit, externalId }, target, mergeCommit);
    recordGitHubPublicationClaim(directory, target.repositoryId, mergeCommit, claim);
    // Create an explicitly nonpassing check first, verify its actual app ID.
    const checkId = validatePublishedCheck(await github(checksToken, root, "POST", {
      name: TRUSTED_CHECK_NAME, head_sha: mergeCommit, external_id: externalId, status: "in_progress",
    }), policy, mergeCommit, externalId, "in_progress");
    await refresh();
    if ((await checkInventory(target, eligible.observed.head, readToken)).length !== 0 ||
        claimedGitHubCheck(await checkInventory(target, mergeCommit, readToken), claim) !== checkId) {
      throw new Error("GitHub check inventory changed before success");
    }
    await refresh();
    validatePublishedCheck(await github(checksToken, root + "/" + checkId, "PATCH", {
      status: "completed", conclusion: "success",
      output: { title: "Mach trusted verification passed", summary: "Verified synthetic merge revision; request " + eligible.requestId },
    }), policy, mergeCommit, externalId, "completed", checkId);
    return Object.freeze({ status: "published-at-observation" as const, checkId, mergeCommit, requestId: eligible.requestId });
  });
}


/** Reconcile a known publication attempt, including a lost create response.
 * Never accept arbitrary check ID or mutate another app's check. This is
 * an authority operation, not proof that GitHub will block a merge.
 */
export async function revokeGitHubTrustedCheck(directory: string, targetInput: unknown, mergeCommit: string,
    tokens: GitHubTokens): Promise<Readonly<{ status: "revoked-at-observation"; checkId: number; mergeCommit: string }>> {
  const target = normalizeMergeTarget(targetInput);
  const readToken = token(tokens.readToken), checksToken = token(tokens.checksToken);
  if (readToken === checksToken) throw new Error("Use separate GitHub read and check-write credentials");
  return withGitHubCheckLock(directory, target.repositoryId, async () => {
    const claim = normalizeGitHubPublicationClaim(readGitHubPublicationClaim(directory, target.repositoryId, mergeCommit), target, mergeCommit);
    assertGitHubRepository(await github(readToken, repoPath(target)), target);
    const checks = await checkInventory(target, mergeCommit, readToken);
    const checkId = claimedGitHubCheck(checks, claim);
    const path = repoPath(target) + "/check-runs/" + checkId;
    const current = await github(readToken, path);
    if (claimedGitHubCheck([current as Record<string, unknown>], claim) !== checkId) throw new Error("Claimed check changed");
    // An already failed check is a valid reconciliation result. Do not
    // retry writes blindly; the exact state was independently re-read.
    const observed = current as Record<string, unknown>;
    if (observed.status !== "completed" || observed.conclusion !== "failure") {
      assertRevokedGitHubCheck(await github(checksToken, path, "PATCH", {
        status: "completed", conclusion: "failure",
        output: { title: "Mach verification revoked", summary: "Authority revoked this verification attempt." },
      }), claim, checkId);
    }
    assertRevokedGitHubCheck(await github(readToken, path), claim, checkId);
    const finalChecks = await checkInventory(target, mergeCommit, readToken);
    if (claimedGitHubCheck(finalChecks, claim) !== checkId) throw new Error("Revoked check inventory changed");
    assertRevokedGitHubCheck(finalChecks[0], claim, checkId);
    return Object.freeze({ status: "revoked-at-observation" as const, checkId, mergeCommit });
  });
}
