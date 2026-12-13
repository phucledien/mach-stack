import { createHash } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { canonicalEvidenceJson } from "../../domain/trusted-evidence.ts";
import { assertGitHubProtection, assertIndependentReviews, assertSameGitHubObservation, buildGitHubObservation,
  normalizeGitHubCheckPolicy, parseGitHubCommit, parseGitHubPull, parseGitHubRef,
  TRUSTED_CHECK_NAME, validatePublishedCheck, assertGitHubRepository, namedGitHubChecks,
  assertNoNamedGitHubStatuses, normalizeGitHubPublicationClaim, claimedGitHubCheck, assertRevokedGitHubCheck, normalizeDisposableMergePolicy, assertDisposableRepository,
  assertDisposableMergeSettings, assertExclusiveMergeProtection, allGitHubChecks, assertDisposableChecks, parseSquashMergeResponse, assertMergedPull, assertHeadBoundGitHubProtection, headBoundPublicationIntent,
  normalizeHeadBoundPublicationIntent, headBoundCheckId, assertHeadBoundCheckState, headBoundInventory } from "../../domain/github-checks.ts";
import type { GitHubCheckPolicy, HeadBoundPublicationIntent } from "../../domain/github-checks.ts";
import { normalizeMergeTarget, validateMergeObservation, normalizeHeadBoundPolicy, HEAD_BOUND_CHECK_NAME, HEAD_BOUND_PROTOCOL } from "../../domain/merge-eligibility.ts";
import type { MergeObservation, MergeTarget, HeadBoundPolicy } from "../../domain/merge-eligibility.ts";
import { consumeMergeEligibility, withGitHubCheckLock, recordGitHubPublicationClaim, readGitHubPublicationClaim, readConsumedMergeEligibility, recordDisposableMergeAttempt, withHeadBoundLedger } from "./merge-eligibility.ts";
import { verifyTrustedEvidence } from "./trusted-evidence.ts";
import type { HeadBoundAuthority } from "./merge-eligibility.ts";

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


// P4d2c.2: separate inactive provider adapter. Never called by the v1
// operator or merge controller. Explicit authority invocation only.
export type HeadBoundGitHubPublication=Readonly<{
  version:2;protocol:typeof HEAD_BOUND_PROTOCOL;status:"head-published-at-observation";
  checkId:number;head:string;requestId:string;contextDigest:string;
}>;
export type HeadBoundGitHubRevocation=Readonly<{
  version:2;protocol:typeof HEAD_BOUND_PROTOCOL;status:"head-revoked-at-observation";
  checkId:number;head:string;requestId:string;contextDigest:string;
}>;
const protectionDigest=(input:unknown)=>createHash("sha256").update(canonicalEvidenceJson(input),"utf8").digest("hex");

async function observeHeadBoundGitHub(target:MergeTarget,policy:HeadBoundPolicy,credential:string){
  const root=repoPath(target),pullPath=root+"/pulls/"+target.pullNumber;
  const refPath=root+"/git/ref/heads/"+target.baseRef.split("/").map(encodeURIComponent).join("/");
  const protectionPath=root+"/branches/"+encodeURIComponent(target.baseRef)+"/protection";
  async function settings(){
    await observeDisposableGitHubRepository(target,credential);
    const rulesets=await github(credential,root+"/rulesets?includes_parents=true&per_page=100");
    if(!Array.isArray(rulesets)||rulesets.length!==0)throw new Error("Rulesets outside HEAD-bound classic protection scope");
    const raw=await github(credential,protectionPath);
    assertHeadBoundGitHubProtection(raw,policy);
    const digest=protectionDigest(raw);
    if(digest!==policy.protectionDigest)throw new Error("HEAD-bound protection digest changed");
    return digest;
  }
  const digest=await settings();
  const pull=parseGitHubPull(await github(credential,pullPath),target);
  const base=parseGitHubRef(await github(credential,refPath),target.baseRef);
  const head=parseGitHubCommit(await github(credential,root+"/git/commits/"+pull.head),pull.head);
  const merge=parseGitHubCommit(await github(credential,root+"/git/commits/"+pull.mergeCommit),pull.mergeCommit);
  const reviewPolicy={appId:policy.verifierAppId,reviewerIds:policy.reviewerIds,minimumReviews:policy.minimumReviews};
  assertIndependentReviews(await github(credential,pullPath+"/reviews?per_page=100"),pull,reviewPolicy);
  assertSameGitHubObservation(pull,parseGitHubPull(await github(credential,pullPath),target));
  if(base!==parseGitHubRef(await github(credential,refPath),target.baseRef))throw new Error("HEAD-bound base moved");
  if(await settings()!==digest)throw new Error("HEAD-bound protection changed during observation");
  // A review can change without modifying PR revision or protection fields.
  // Re-read quorum before returning the normalized observation.
  assertIndependentReviews(await github(credential,pullPath+"/reviews?per_page=100"),pull,reviewPolicy);
  return {observation:buildGitHubObservation(target,pull,base,head,merge),protectionDigest:digest};
}
async function verifyHeadBoundInventory(target:MergeTarget,policy:HeadBoundPolicy,intent:HeadBoundPublicationIntent,
    currentMerge:string,history:readonly string[],tokens:GitHubTokens,phase:"unused"|"in_progress"|"success",checkId?:number):Promise<void>{
  const ordinaryNames=new Set(policy.requiredChecks.map(c=>c.context));
  let currentChecks:Record<string,unknown>[]=[];
  let headChecks:Record<string,unknown>[]=[];
  for(const revision of [intent.head,...history]){
    const root=repoPath(target)+"/commits/"+revision;
    const statuses=await github(tokens.readToken,root+"/statuses?per_page=100");
    const checks=headBoundInventory(await github(tokens.checksToken,root+"/check-runs?filter=all&per_page=100"),statuses,revision);
    // headBoundInventory verifies the bounded array and status shape.
    if((statuses as Record<string,unknown>[]).some(s=>typeof s.context==="string"&&ordinaryNames.has(s.context)))
      throw new Error("Conflicting HEAD-bound required commit status");
    const named=checks.filter(c=>c.name===HEAD_BOUND_CHECK_NAME);
    if(revision===intent.head){
      headChecks=checks;
      if(phase==="unused"){
        if(named.length!==0)throw new Error("Existing HEAD-bound trusted check");
      }else{
        if(named.length!==1)throw new Error("Missing or ambiguous HEAD-bound check");
        assertHeadBoundCheckState(named[0],intent,phase,checkId);
      }
    }else{
      if(named.length!==0)throw new Error("Conflicting HEAD-bound check on synthetic history");
      if(revision===currentMerge)currentChecks=checks;
    }
  }
  // Require ordinary source-pinned CI success, not just trusted evidence.
  for(const required of policy.requiredChecks){
    if(required.context===HEAD_BOUND_CHECK_NAME)continue;
    const all=[...headChecks,...currentChecks].filter(c=>c.name===required.context);
    if(all.length===0||all.some(c=>{
      const app=c.app;
      return app===null||typeof app!=="object"||Array.isArray(app)||
        (app as Record<string,unknown>).id!==required.appId||c.status!=="completed"||c.conclusion!=="success";
    }))throw new Error("HEAD-bound required ordinary check not successful: "+required.context);
  }
}
function headPublicationResult(intent:HeadBoundPublicationIntent,checkId:number):HeadBoundGitHubPublication{
  return {version:2,protocol:HEAD_BOUND_PROTOCOL,status:"head-published-at-observation",checkId,
    head:intent.head,requestId:intent.requestId,contextDigest:intent.contextDigest};
}
function headRevocationResult(intent:HeadBoundPublicationIntent,checkId:number):HeadBoundGitHubRevocation{
  return {version:2,protocol:HEAD_BOUND_PROTOCOL,status:"head-revoked-at-observation",checkId,
    head:intent.head,requestId:intent.requestId,contextDigest:intent.contextDigest};
}
function headCreatedRecord(intent:HeadBoundPublicationIntent,checkId:number){
  return {version:2,protocol:HEAD_BOUND_PROTOCOL,checkId,intent};
}

/** Independent authority only. P4d2c.2 does not activate a repository,
 * grant merge permission, change protection, or provide a merge endpoint. */
export async function publishGitHubHeadBoundCheck(directory:string,targetInput:unknown,tokensInput:GitHubTokens,
    evidence:unknown,loadCurrentAuthority:()=>Promise<HeadBoundAuthority>):Promise<HeadBoundGitHubPublication>{
  const target=normalizeMergeTarget(targetInput);
  const tokens={readToken:token(tokensInput.readToken),checksToken:token(tokensInput.checksToken)};
  if(tokens.readToken===tokens.checksToken)throw new Error("Use separate GitHub read and check-write credentials");
  const signed:unknown=JSON.parse(canonicalEvidenceJson(evidence));
  return withHeadBoundLedger(directory,target,async session=>{
    const initial=await loadCurrentAuthority(),policy=normalizeHeadBoundPolicy(initial.policy);
    const load=async()=>{
      const latest=await loadCurrentAuthority();
      if(canonicalEvidenceJson(normalizeHeadBoundPolicy(latest.policy))!==canonicalEvidenceJson(policy))
        throw new Error("HEAD-bound authority policy changed");
      return latest;
    };
    const observe=(selected:MergeTarget)=>observeHeadBoundGitHub(selected,policy,tokens.readToken);
    const claim=await session.consume(signed,load,observe);
    const intent=headBoundPublicationIntent(claim,policy);
    const root=repoPath(target)+"/check-runs";
    async function refresh(phase:"unused"|"in_progress"|"success",id?:number){
      const fresh=await session.revalidate(signed,load,observe);
      assertSameGitHubObservation(claim,fresh.claim);
      const history=session.history(claim,fresh.observed.mergeCommit);
      await verifyHeadBoundInventory(target,policy,intent,fresh.observed.mergeCommit,history,tokens,phase,id);
      if(id!==undefined)assertHeadBoundCheckState(await github(tokens.checksToken,root+"/"+id),intent,
        phase==="unused"?"in_progress":phase,id);
      const final=await session.revalidate(signed,load,observe);
      assertSameGitHubObservation(claim,final.claim);
      // A stable inventory window is required; regeneration between
      // completed phases is permitted, never silently skip a new SHA.
      session.history(claim,final.observed.mergeCommit);
      assertSameGitHubObservation(fresh.observed,final.observed);
      if(Date.now()>=intent.expiresAtMs||Date.now()<claim.consumedAtMs)
        throw new Error("HEAD-bound publication expired or clock invalid");
    }
    await refresh("unused");
    session.record(intent.head,"publication",intent);
    const checkId=assertHeadBoundCheckState(await github(tokens.checksToken,root,"POST",{
      name:HEAD_BOUND_CHECK_NAME,head_sha:intent.head,external_id:intent.externalId,status:"in_progress",
    }),intent,"in_progress");
    session.record(intent.head,"created",headCreatedRecord(intent,checkId));
    await refresh("in_progress",checkId);
    assertHeadBoundCheckState(await github(tokens.checksToken,root+"/"+checkId,"PATCH",{
      status:"completed",conclusion:"success",
      output:{title:"Mach HEAD-bound verification passed",summary:"Exact-context verification; request "+intent.requestId},
    }),intent,"success",checkId);
    await refresh("success",checkId);
    const result=headPublicationResult(intent,checkId);
    session.record(intent.head,"published",result);
    return Object.freeze(result);
  });
}

/** Deny the exact claimed HEAD check even after request expiry or rotation.
 * No arbitrary check ID, no success publication, no merge. A lost response
 * may be reconciled by reads, but no automatic or blind repeated PATCH. */
export async function revokeGitHubHeadBoundCheck(directory:string,targetInput:unknown,head:string,
    tokensInput:GitHubTokens):Promise<HeadBoundGitHubRevocation>{
  const target=normalizeMergeTarget(targetInput);
  const tokens={readToken:token(tokensInput.readToken),checksToken:token(tokensInput.checksToken)};
  if(tokens.readToken===tokens.checksToken)throw new Error("Use separate GitHub read and check-write credentials");
  return withHeadBoundLedger(directory,target,async session=>{
    const intent=normalizeHeadBoundPublicationIntent(session.read(head,"publication"),target,head);
    session.assertClaimForRevocation(head,intent.requestId,intent.contextDigest,intent.expiresAtMs,intent.externalId,
      protectionDigest(intent.policy));
    assertGitHubRepository(await github(tokens.readToken,repoPath(target)),target);
    const root=repoPath(target)+"/check-runs";
    async function exact(){
      const all=allGitHubChecks(await github(tokens.checksToken,repoPath(target)+"/commits/"+head+"/check-runs?filter=all&per_page=100"),head);
      const named=all.filter(c=>c.name===HEAD_BOUND_CHECK_NAME);
      if(named.length!==1)throw new Error("Missing or ambiguous claimed HEAD-bound check");
      return {id:headBoundCheckId(named[0],intent),check:named[0]};
    }
    const found=await exact(),id=found.id;
    if(session.has(head,"created")&&canonicalEvidenceJson(session.read(head,"created"))!==
        canonicalEvidenceJson(headCreatedRecord(intent,id)))throw new Error("HEAD-bound created record mismatch");
    if(session.has(head,"published")&&canonicalEvidenceJson(session.read(head,"published"))!==
        canonicalEvidenceJson(headPublicationResult(intent,id)))throw new Error("HEAD-bound published record mismatch");
    const marker={version:2,protocol:HEAD_BOUND_PROTOCOL,checkId:id,intent};
    const result=headRevocationResult(intent,id);
    const current=await github(tokens.checksToken,root+"/"+id);
    if(headBoundCheckId(current,intent)!==id)throw new Error("HEAD-bound check ID changed");
    const existing=session.has(head,"revocation");
    if(existing&&canonicalEvidenceJson(session.read(head,"revocation"))!==canonicalEvidenceJson(marker))
      throw new Error("HEAD-bound revocation marker mismatch");
    if(session.has(head,"revoked")&&(!existing||canonicalEvidenceJson(session.read(head,"revoked"))!==canonicalEvidenceJson(result)))
      throw new Error("HEAD-bound revocation proof mismatch");
    const failure=(value:unknown)=>{
      try{assertHeadBoundCheckState(value,intent,"failure",id);return true;}catch{return false;}
    };
    if(!existing)session.record(head,"revocation",marker);
    if(!failure(current)){
      if(existing)throw new Error("HEAD-bound revocation uncertain; do not retry provider write");
      assertHeadBoundCheckState(await github(tokens.checksToken,root+"/"+id,"PATCH",{
        status:"completed",conclusion:"failure",
        output:{title:"Mach HEAD-bound verification revoked",summary:"Authority revoked this exact claim."},
      }),intent,"failure",id);
    }
    assertHeadBoundCheckState(await github(tokens.checksToken,root+"/"+id),intent,"failure",id);
    const final=await exact();
    assertHeadBoundCheckState(final.check,intent,"failure",id);
    if(!session.has(head,"revoked"))session.record(head,"revoked",result);
    return Object.freeze(result);
  });
}


// P4d2c.3 — explicit disposable controller, not wired into any operator CLI.
// The authority must keep the merger credential exclusive and freeze
// external authority/settings mutations for the entire attempt.
export type HeadBoundGitHubMerge=Readonly<{
  version:2;protocol:typeof HEAD_BOUND_PROTOCOL;status:"head-merged-and-observed";
  target:MergeTarget;requestId:string;contextDigest:string;checkId:number;
  base:string;head:string;commit:string;tree:string;
}>;
// Shared exact published-authority refresh. Provider reads only; the existing
// lock may append synthetic observation history, never a merge-attempt marker.
type PublishedSession=Parameters<Parameters<typeof withHeadBoundLedger>[2]>[0];
async function preparePublishedHead(session:PublishedSession,target:MergeTarget,tokens:GitHubTokens,
    signed:unknown,loadCurrentAuthority:()=>Promise<HeadBoundAuthority>){
  session.assertMergeUnspent();
  const initial=await loadCurrentAuthority(),policy=normalizeHeadBoundPolicy(initial.policy);
  const load=async()=>{
    const latest=await loadCurrentAuthority();
    if(canonicalEvidenceJson(normalizeHeadBoundPolicy(latest.policy))!==canonicalEvidenceJson(policy))
      throw new Error("HEAD-bound merge authority policy changed");
    return latest;
  };
  const observe=(selected:MergeTarget)=>observeHeadBoundGitHub(selected,policy,tokens.readToken);
  const first=await session.revalidate(signed,load,observe),claim=first.claim;
  const registration=claim.registration,head=registration.head;
  const intent=headBoundPublicationIntent(claim,policy);
  const root=repoPath(target),checkPath=root+"/check-runs";
  const publication=session.read(head,"published");
  if(publication===null||typeof publication!=="object"||Array.isArray(publication))
    throw new Error("Missing HEAD-bound completed publication");
  const rawId=(publication as Record<string,unknown>).checkId;
  if(typeof rawId!=="number"||!Number.isSafeInteger(rawId)||rawId<=0)
    throw new Error("Invalid HEAD-bound published check ID");
  const checkId:number=rawId;
  function assertRecords(){
    if(session.has(head,"revocation")||session.has(head,"revoked"))
      throw new Error("HEAD-bound claim revoked or revocation uncertain");
    assertSameGitHubObservation(session.read(head,"publication"),intent);
    assertSameGitHubObservation(session.read(head,"created"),headCreatedRecord(intent,checkId));
    assertSameGitHubObservation(session.read(head,"published"),headPublicationResult(intent,checkId));
  }
  // Preserve even the first synthetic observation of this attempt.
  session.history(claim,first.observed.mergeCommit);
  async function refresh(){
    assertRecords();
    const before=await session.revalidate(signed,load,observe);
    assertSameGitHubObservation(claim,before.claim);
    const history=session.history(claim,before.observed.mergeCommit);
    await verifyHeadBoundInventory(target,policy,intent,before.observed.mergeCommit,history,tokens,"success",checkId);
    assertHeadBoundCheckState(await github(tokens.checksToken,checkPath+"/"+checkId),intent,"success",checkId);
    const after=await session.revalidate(signed,load,observe);
    session.history(claim,after.observed.mergeCommit);
    assertSameGitHubObservation(claim,after.claim);
    assertSameGitHubObservation(before.observed,after.observed);
    assertRecords();
    if(Date.now()>=intent.expiresAtMs||Date.now()<claim.consumedAtMs)
      throw new Error("HEAD-bound merge expired or clock invalid");
    return after.observed;
  }
  return {registration,head,intent,root,checkId,claim,refresh};
}
export type HeadBoundPublishedObservation=Readonly<{
  target:MergeTarget;requestId:string;contextDigest:string;checkId:number;base:string;head:string;tree:string;
}>;
export async function inspectGitHubHeadBoundPublication(directory:string,targetInput:unknown,tokensInput:GitHubTokens,
    evidence:unknown,loadCurrentAuthority:()=>Promise<HeadBoundAuthority>):Promise<HeadBoundPublishedObservation>{
  const target=normalizeMergeTarget(targetInput);
  const tokens={readToken:token(tokensInput.readToken),checksToken:token(tokensInput.checksToken)};
  if(tokens.readToken===tokens.checksToken)throw new Error("Use separate reader and verifier credentials");
  const signed:unknown=JSON.parse(canonicalEvidenceJson(evidence));
  return withHeadBoundLedger(directory,target,async session=>{
    const {registration,head,checkId,refresh}=await preparePublishedHead(session,target,tokens,signed,loadCurrentAuthority);
    await refresh();
    return Object.freeze({target,requestId:registration.requestId,contextDigest:registration.contextDigest,
      checkId,base:registration.base,head,tree:registration.tree});
  });
}

export async function mergeGitHubHeadBoundCandidate(directory:string,targetInput:unknown,
    mode:unknown,tokensInput:GitHubDisposableTokens,evidence:unknown,
    loadCurrentAuthority:()=>Promise<HeadBoundAuthority>):Promise<HeadBoundGitHubMerge>{
  if(mode!=="disposable-head-v2")throw new Error("Explicit disposable HEAD-bound merge mode required");
  const target=normalizeMergeTarget(targetInput);
  const tokens={readToken:token(tokensInput.readToken),checksToken:token(tokensInput.checksToken)};
  const mergeToken=token(tokensInput.mergeToken);
  if(new Set([tokens.readToken,tokens.checksToken,mergeToken]).size!==3)
    throw new Error("Use separate reader, check and merger credentials");
  const signed:unknown=JSON.parse(canonicalEvidenceJson(evidence));
  return withHeadBoundLedger(directory,target,async session=>{
    const {registration,head,intent,root,checkId,claim,refresh}=await preparePublishedHead(session,target,tokens,signed,loadCurrentAuthority);
    const before=await refresh();
    // Permanent repository-wide marker: even another PR/HEAD cannot rearm
    // this disposable ledger after an uncertain or settled merge attempt.
    session.recordMergeAttempt({version:2,protocol:HEAD_BOUND_PROTOCOL,target,requestId:registration.requestId,
      contextDigest:registration.contextDigest,checkId,base:registration.base,head,tree:registration.tree,
      mergeCommit:before.mergeCommit});
    // Equivalent regenerated synthetic SHA is allowed between complete
    // refresh windows; each window still requires stable exact observation.
    await refresh();
    if(Date.now()>=intent.expiresAtMs||Date.now()<claim.consumedAtMs)
      throw new Error("HEAD-bound merge expired or clock invalid");
    const commit=parseSquashMergeResponse(await github(mergeToken,root+"/pulls/"+target.pullNumber+"/merge","PUT",
      {sha:head,merge_method:"squash"}));
    const result=parseGitHubCommit(await github(tokens.readToken,root+"/git/commits/"+commit),commit);
    assertMergedPull(await github(tokens.readToken,root+"/pulls/"+target.pullNumber),target,head,commit);
    const refPath=root+"/git/ref/heads/"+target.baseRef.split("/").map(encodeURIComponent).join("/");
    if(result.tree!==registration.tree||result.parents.length!==1||result.parents[0]!==registration.base||
       parseGitHubRef(await github(tokens.readToken,refPath),target.baseRef)!==commit)
      throw new Error("HEAD-bound merged parent/tree/tip mismatch; stop and reconcile");
    const merged:HeadBoundGitHubMerge={version:2,protocol:HEAD_BOUND_PROTOCOL,status:"head-merged-and-observed",
      target,requestId:registration.requestId,contextDigest:registration.contextDigest,checkId,
      base:registration.base,head,commit,tree:result.tree};
    session.recordMerged(merged);
    return Object.freeze(merged);
  });
}
