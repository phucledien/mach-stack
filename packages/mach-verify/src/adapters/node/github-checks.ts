import { createHash } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { canonicalEvidenceJson } from "../../domain/trusted-evidence.ts";
import { assertGitHubProtection, assertIndependentReviews, assertSameGitHubObservation, buildGitHubObservation,
  normalizeGitHubCheckPolicy, parseGitHubCommit, parseGitHubPull, parseGitHubRef,
  TRUSTED_CHECK_NAME, validatePublishedCheck, assertGitHubRepository, namedGitHubChecks,
  assertNoNamedGitHubStatuses, normalizeGitHubPublicationClaim, claimedGitHubCheck, assertRevokedGitHubCheck, normalizeDisposableMergePolicy, assertDisposableRepository,
  assertDisposableMergeSettings, assertExclusiveMergeProtection, allGitHubChecks, assertDisposableChecks, parseSquashMergeResponse, assertMergedPull } from "../../domain/github-checks.ts";
import type { GitHubCheckPolicy } from "../../domain/github-checks.ts";
import { normalizeMergeTarget, validateMergeObservation } from "../../domain/merge-eligibility.ts";
import type { MergeObservation, MergeTarget } from "../../domain/merge-eligibility.ts";
import { consumeMergeEligibility, withGitHubCheckLock, recordGitHubPublicationClaim, readGitHubPublicationClaim, readConsumedMergeEligibility, recordDisposableMergeAttempt } from "./merge-eligibility.ts";
import { verifyTrustedEvidence } from "./trusted-evidence.ts";

export type GitHubTokens = Readonly<{ readToken: string; checksToken: string }>;
export type CurrentEvidenceAuthority = Readonly<{ expected: unknown; publicKey: KeyObject }>;
export type GitHubCheckPublication = Readonly<{
  status: "published-at-observation"; checkId: number; mergeCommit: string; requestId: string;
}>;

// Do not copy arbitrary error messages or causes into operator logs.
export function githubTransportError(method: string, endpoint: string, error: unknown): Error {
  const allowed = new Set(["ECONNRESET", "EPIPE", "ETIMEDOUT", "EAI_AGAIN", "ENOTFOUND",
    "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_SOCKET", "UND_ERR_CONNECT_TIMEOUT",
    "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT", "ABORT_ERR", "CERT_HAS_EXPIRED",
    "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "SELF_SIGNED_CERT_IN_CHAIN"]);
  const cause: unknown = error instanceof Error ? error.cause : undefined;
  const code = cause !== null && typeof cause === "object" && "code" in cause ? cause.code : undefined;
  const safe = typeof code === "string" && allowed.has(code) ? code :
    error instanceof Error && error.name === "TimeoutError" ? "TIMEOUT" : "NETWORK_ERROR";
  // Callers supply only fixed or independently validated provider paths.
  return new Error("GitHub " + method + " " + endpoint + " transport failed (" + safe + "); outcome unconfirmed");
}

const MAX_RESPONSE = 2 * 1024 * 1024;
function token(value: string): string {
  if (typeof value !== "string" || value.length < 16 || value.length > 8192 ||
      !/^[A-Za-z0-9_.~+\/-]+={0,2}(?![\s\S])/.test(value)) throw new Error("Invalid GitHub credential");
  return value;
}
async function github(credential: string, endpoint: string, method: "GET" | "POST" | "PATCH" | "PUT" = "GET", body?: unknown): Promise<unknown> {
  // Endpoints are built only from validated target components and fixed paths.
  const response = await fetch("https://api.github.com" + endpoint, {
    method, redirect: "error", signal: AbortSignal.timeout(15_000),
    headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + credential,
      "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json",
      "Cache-Control": "no-cache, no-store", Connection: "close" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }).catch((error: unknown) => { throw githubTransportError(method, endpoint, error); });
  if (response.status !== (method === "POST" && endpoint !== "/graphql" ? 201 : 200)) {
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
/** Read-only repository preflight shared by the operator and merge controller.
 * The GraphQL POST is a fixed query, never a mutation or caller-supplied text. */
export async function observeDisposableGitHubRepository(targetInput: unknown, readCredential: string): Promise<void> {
  const target = normalizeMergeTarget(targetInput);
  const credential = token(readCredential);
  const [owner, name] = target.repository.split("/");
  assertDisposableRepository(await github(credential, repoPath(target)), target);
  assertDisposableMergeSettings(await github(credential, "/graphql", "POST", {
    query: "query MachMergeSettings($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { databaseId nameWithOwner autoMergeAllowed squashMergeAllowed } }",
    variables: { owner, name },
  }), target);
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

async function checkInventory(target: MergeTarget, commit: string, readCredential: string, checksCredential: string): Promise<Record<string, unknown>[]> {
  const path = repoPath(target) + "/commits/" + commit;
  const checks = namedGitHubChecks(await github(checksCredential, path + "/check-runs?filter=all&per_page=100"), commit);
  assertNoNamedGitHubStatuses(await github(readCredential, path + "/statuses?per_page=100"));
  return checks;
}
async function assertUnusedCheckRevisions(target: MergeTarget, observed: MergeObservation, readCredential: string, checksCredential: string): Promise<void> {
  for (const commit of [observed.head, observed.mergeCommit]) {
    if ((await checkInventory(target, commit, readCredential, checksCredential)).length !== 0) {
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
    loadCurrentAuthority: () => Promise<CurrentEvidenceAuthority>, expectedMergeCommit?: string): Promise<GitHubCheckPublication> {
  const target = normalizeMergeTarget(targetInput);
  if (expectedMergeCommit !== undefined && !/^[0-9a-f]{40}(?![\s\S])/.test(expectedMergeCommit)) throw new Error("Invalid expected synthetic merge revision");
  const policy = normalizeGitHubCheckPolicy(policyInput);
  const readToken = token(tokens.readToken), checksToken = token(tokens.checksToken);
  if (readToken === checksToken) throw new Error("Use separate GitHub read and check-write credentials");
  const signed: unknown = JSON.parse(canonicalEvidenceJson(evidence));
  return withGitHubCheckLock(directory, target.repositoryId, async () => {
    const initial = await loadCurrentAuthority();
    const eligible = await consumeMergeEligibility(directory, target, initial.expected, signed, initial.publicKey,
      async current => {
        const observed=await observe(current, policy, readToken);
        if(expectedMergeCommit!==undefined && observed.mergeCommit!==expectedMergeCommit)
          throw new Error("Synthetic merge revision changed before eligibility consumption");
        return observed;
      });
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
    await assertUnusedCheckRevisions(target, eligible.observed, readToken, checksToken);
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
    if ((await checkInventory(target, eligible.observed.head, readToken, checksToken)).length !== 0 ||
        claimedGitHubCheck(await checkInventory(target, mergeCommit, readToken, checksToken), claim) !== checkId) {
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
    tokens: GitHubTokens, expected?: Readonly<{checkId:number; appId:number; head:string; externalId:string}>): Promise<Readonly<{ status: "revoked-at-observation"; checkId: number; mergeCommit: string }>> {
  const target = normalizeMergeTarget(targetInput);
  const readToken = token(tokens.readToken), checksToken = token(tokens.checksToken);
  if (readToken === checksToken) throw new Error("Use separate GitHub read and check-write credentials");
  return withGitHubCheckLock(directory, target.repositoryId, async () => {
    const claim = normalizeGitHubPublicationClaim(readGitHubPublicationClaim(directory, target.repositoryId, mergeCommit), target, mergeCommit);
    if(expected!==undefined && (claim.appId!==expected.appId || claim.head!==expected.head ||
        claim.externalId!==expected.externalId || !Number.isSafeInteger(expected.checkId) || expected.checkId<=0)){
      throw new Error("Reconciliation expectation does not match durable claim");
    }
    assertGitHubRepository(await github(readToken, repoPath(target)), target);
    const checks = await checkInventory(target, mergeCommit, readToken, checksToken);
    const checkId = claimedGitHubCheck(checks, claim);
    if(expected!==undefined && checkId!==expected.checkId) throw new Error("Reconciliation check ID differs from expectation");
    const path = repoPath(target) + "/check-runs/" + checkId;
    const current = await github(checksToken, path);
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
    assertRevokedGitHubCheck(await github(checksToken, path), claim, checkId);
    const finalChecks = await checkInventory(target, mergeCommit, readToken, checksToken);
    if (claimedGitHubCheck(finalChecks, claim) !== checkId) throw new Error("Revoked check inventory changed");
    assertRevokedGitHubCheck(finalChecks[0], claim, checkId);
    return Object.freeze({ status: "revoked-at-observation" as const, checkId, mergeCommit });
  });
}


export type GitHubDisposableTokens = GitHubTokens & Readonly<{ mergeToken: string }>;
export type GitHubDisposableMergeResult = Readonly<{
  status: "merged-and-observed"; requestId: string; checkId: number; commit: string; tree: string;
}>;

/** Disposable operator-only probe. Assumes independently held scoped App
 * credentials, exclusive merger custody and frozen authority/settings.
 * Not an unattended merge API or a provider-side compare-and-swap. */
export async function mergeGitHubDisposableCandidate(directory: string, targetInput: unknown, policyInput: unknown,
    mergePolicyInput: unknown, tokens: GitHubDisposableTokens, evidence: unknown,
    loadCurrentAuthority: () => Promise<CurrentEvidenceAuthority>): Promise<GitHubDisposableMergeResult> {
  const target = normalizeMergeTarget(targetInput);
  const policy = normalizeGitHubCheckPolicy(policyInput);
  const mergePolicy = normalizeDisposableMergePolicy(mergePolicyInput, policy);
  const readToken = token(tokens.readToken), checksToken = token(tokens.checksToken), mergeToken = token(tokens.mergeToken);
  if (new Set([readToken, checksToken, mergeToken]).size !== 3) throw new Error("Use separate reader, check and merge credentials");
  const signed: unknown = JSON.parse(canonicalEvidenceJson(evidence));
  const root = repoPath(target);
  const refPath = root + "/git/ref/heads/" + target.baseRef.split("/").map(encodeURIComponent).join("/");
  const protectionPath = root + "/branches/" + encodeURIComponent(target.baseRef) + "/protection";
  return withGitHubCheckLock(directory, target.repositoryId, async () => {
    const initial = await loadCurrentAuthority();
    const payload = verifyTrustedEvidence(initial.expected, signed, initial.publicKey);
    const eligible = readConsumedMergeEligibility(directory, target, payload);
    const claim = normalizeGitHubPublicationClaim(readGitHubPublicationClaim(directory, target.repositoryId, eligible.observed.mergeCommit),
      target, eligible.observed.mergeCommit);
    if (claim.appId !== policy.appId || claim.head !== payload.head ||
        claim.externalId !== "mach:" + payload.requestId + ":" + eligible.contextDigest) {
      throw new Error("Publication claim does not match consumed request");
    }

    async function refresh(): Promise<number> {
      await observeDisposableGitHubRepository(target, readToken);
      const rulesets = await github(readToken, root + "/rulesets?includes_parents=true&per_page=100");
      if (!Array.isArray(rulesets) || rulesets.length !== 0) throw new Error("Rulesets outside disposable classic protection scope");
      assertExclusiveMergeProtection(await github(readToken, protectionPath), policy, mergePolicy);
      const current = validateMergeObservation(await observe(target, policy, readToken), target, payload);
      assertSameGitHubObservation(eligible.observed, current);
      const headPath = root + "/commits/" + payload.head;
      const mergePath = root + "/commits/" + claim.mergeCommit;
      const headChecks = allGitHubChecks(await github(checksToken, headPath + "/check-runs?filter=all&per_page=100"), payload.head);
      const mergeChecks = allGitHubChecks(await github(checksToken, mergePath + "/check-runs?filter=all&per_page=100"), claim.mergeCommit);
      const checkId = assertDisposableChecks(headChecks, mergeChecks,
        await github(readToken, headPath + "/statuses?per_page=100"), await github(readToken, mergePath + "/statuses?per_page=100"),
        claim, mergePolicy);
      assertExclusiveMergeProtection(await github(readToken, protectionPath), policy, mergePolicy);
      if (parseGitHubRef(await github(readToken, refPath), target.baseRef) !== payload.base) throw new Error("Base moved");
      const latest = await loadCurrentAuthority();
      const latestPayload = verifyTrustedEvidence(latest.expected, signed, latest.publicKey);
      const currentEligibility = readConsumedMergeEligibility(directory, target, latestPayload);
      if (canonicalEvidenceJson(currentEligibility) !== canonicalEvidenceJson(eligible)) throw new Error("Merge authority changed");
      return checkId;
    }

    const checkId = await refresh();
    // Persist before the first possible protected branch write. No automatic
    // retry even on 403/409/timeout, no new request rearm after ambiguity.
    recordDisposableMergeAttempt(directory, target.repositoryId, {
      version: 1, target, requestId: payload.requestId, contextDigest: eligible.contextDigest,
      base: payload.base, head: payload.head, tree: payload.tree, mergeCommit: claim.mergeCommit, checkId,
    });
    if (await refresh() !== checkId) throw new Error("Check identity changed");
    if (Date.now() >= eligible.expiresAtMs || Date.now() < eligible.consumedAtMs) throw new Error("Merge request expired or clock invalid");
    const commit = parseSquashMergeResponse(await github(mergeToken, root + "/pulls/" + target.pullNumber + "/merge",
      "PUT", { sha: payload.head, merge_method: "squash" }));
    const result = parseGitHubCommit(await github(readToken, root + "/git/commits/" + commit), commit);
    assertMergedPull(await github(readToken, root + "/pulls/" + target.pullNumber), target, payload.head, commit);
    if (result.tree !== payload.tree || result.parents.length !== 1 || result.parents[0] !== payload.base ||
        parseGitHubRef(await github(readToken, refPath), target.baseRef) !== commit) {
      throw new Error("Merged branch parent/tree mismatch; stop and reconcile");
    }
    return Object.freeze({ status: "merged-and-observed" as const, requestId: payload.requestId, checkId, commit, tree: result.tree });
  });
}
