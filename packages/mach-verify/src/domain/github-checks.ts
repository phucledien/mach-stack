import { canonicalEvidenceJson } from "./trusted-evidence.ts";
import type { MergeObservation, MergeTarget, HeadBoundPolicy, HeadBoundClaim } from "./merge-eligibility.ts";
import { HEAD_BOUND_CHECK_NAME, HEAD_BOUND_PROTOCOL, normalizeMergeTarget, normalizeHeadBoundPolicy } from "./merge-eligibility.ts";

export const TRUSTED_CHECK_NAME = "mach/trusted-evidence-v1";
export type GitHubCheckPolicy = Readonly<{ appId: number; reviewerIds: readonly number[]; minimumReviews: number }>;
const oid = /^[0-9a-f]{40}(?![\s\S])/;

function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid GitHub object");
  return value as Record<string, unknown>;
}
function positive(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
function sha(value: unknown): string {
  if (typeof value !== "string" || !oid.test(value) || !/[1-9a-f]/.test(value)) throw new Error("Invalid GitHub object identity");
  return value;
}
function enabled(value: unknown): boolean {
  return object(value).enabled === true;
}
function disabled(value: unknown): boolean {
  return object(value).enabled === false;
}
function noAllowances(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  const obj = object(value);
  return ["users", "teams", "apps"].every(key => {
    const list = obj[key];
    return Array.isArray(list) && list.length === 0;
  });
}
export function normalizeGitHubCheckPolicy(value: unknown): GitHubCheckPolicy {
  const obj = object(value);
  if (Object.keys(obj).length !== 3 || !positive(obj.appId) ||
      !positive(obj.minimumReviews) || obj.minimumReviews > 6 ||
      !Array.isArray(obj.reviewerIds) || obj.reviewerIds.length > 64 ||
      !Array.from(obj.reviewerIds).every(positive) || new Set(obj.reviewerIds).size !== obj.reviewerIds.length ||
      obj.reviewerIds.length < obj.minimumReviews) throw new Error("Invalid independent GitHub check policy");
  return Object.freeze({ appId: obj.appId, minimumReviews: obj.minimumReviews,
    reviewerIds: Object.freeze([...obj.reviewerIds] as number[]) });
}

export function assertGitHubProtection(input: unknown, policy: GitHubCheckPolicy): void {
  const value = object(input), checks = object(value.required_status_checks);
  const reviews = object(value.required_pull_request_reviews);
  if (checks.strict !== true || !Array.isArray(checks.checks) ||
      !enabled(value.enforce_admins) || !disabled(value.allow_force_pushes) || !disabled(value.allow_deletions) ||
      reviews.dismiss_stale_reviews !== true || reviews.require_last_push_approval !== true ||
      !positive(reviews.required_approving_review_count) ||
      !noAllowances(reviews.bypass_pull_request_allowances) || !noAllowances(reviews.dismissal_restrictions)) {
    throw new Error("GitHub branch protection is not strict or has unsafe review bypass");
  }
  const matching = checks.checks.map(object).filter(check => check.context === TRUSTED_CHECK_NAME);
  if (matching.length !== 1 || matching[0]?.app_id !== policy.appId) {
    throw new Error("Required check must be pinned to the independently trusted GitHub App");
  }
}

export type GitHubPull = Readonly<{
  base: string; head: string; mergeCommit: string; authorId: number;
}>;
export function parseGitHubPull(input: unknown, target: MergeTarget): GitHubPull {
  const value = object(input), base = object(value.base), head = object(value.head);
  const baseRepo = object(base.repo), headRepo = object(head.repo), user = object(value.user);
  if (value.number !== target.pullNumber || value.state !== "open" || value.draft !== false ||
      value.merged !== false || value.mergeable !== true || base.ref !== target.baseRef ||
      baseRepo.id !== target.repositoryId || headRepo.id !== target.repositoryId ||
      typeof baseRepo.full_name !== "string" || baseRepo.full_name.toLowerCase() !== target.repository ||
      typeof headRepo.full_name !== "string" || headRepo.full_name.toLowerCase() !== target.repository ||
      !positive(user.id)) throw new Error("GitHub PR is not an open mergeable same-repository candidate");
  return Object.freeze({ base: sha(base.sha), head: sha(head.sha), mergeCommit: sha(value.merge_commit_sha), authorId: user.id });
}
export function parseGitHubRef(input: unknown, baseRef: string): string {
  const value = object(input), ref = object(value.object);
  if (value.ref !== "refs/heads/" + baseRef || ref.type !== "commit") throw new Error("Unexpected GitHub branch ref");
  return sha(ref.sha);
}
export function parseGitHubCommit(input: unknown, expected: string): { tree: string; parents: string[] } {
  const value = object(input), tree = object(value.tree);
  if (sha(value.sha) !== expected || !Array.isArray(value.parents) || value.parents.length > 64) {
    throw new Error("Unexpected GitHub commit");
  }
  return { tree: sha(tree.sha), parents: value.parents.map(parent => sha(object(parent).sha)) };
}

export function assertIndependentReviews(input: unknown, pull: GitHubPull, policy: GitHubCheckPolicy): void {
  // GitHub lists reviews in chronological order. Ignore comment-only reviews;
  // a later dismissal, pending review or change request is not approval.
  if (!Array.isArray(input) || input.length >= 100) throw new Error("Incomplete or oversized GitHub reviews");
  const latest = new Map<number, { state: string; commit: unknown }>();
  const seen = new Set<number>();
  for (const item of input) {
    const review = object(item), user = object(review.user);
    if (!positive(review.id) || seen.has(review.id) || !positive(user.id) ||
        typeof review.state !== "string" || !["APPROVED", "CHANGES_REQUESTED", "COMMENTED", "DISMISSED", "PENDING"].includes(review.state)) {
      throw new Error("Invalid GitHub review record");
    }
    seen.add(review.id);
    if (user.type !== "User" || user.id === pull.authorId || !policy.reviewerIds.includes(user.id) ||
        review.state === "COMMENTED") continue;
    latest.set(user.id, { state: review.state, commit: review.commit_id });
  }
  if ([...latest.values()].some(review => review.state === "CHANGES_REQUESTED") ||
      [...latest.values()].filter(review => review.state === "APPROVED" && review.commit === pull.head).length < policy.minimumReviews) {
    throw new Error("Independent exact-HEAD reviews not satisfied");
  }
}
export function buildGitHubObservation(target: MergeTarget, pull: GitHubPull, currentBase: string,
    head: { tree: string }, merge: { tree: string; parents: string[] }): MergeObservation {
  if (currentBase !== pull.base || head.tree !== merge.tree || merge.parents.length !== 2 ||
      merge.parents[0] !== pull.base || merge.parents[1] !== pull.head ||
      pull.mergeCommit === pull.head || pull.mergeCommit === pull.base) {
    throw new Error("GitHub synthetic merge tree or parents differ");
  }
  return Object.freeze({ target, headRepositoryId: target.repositoryId, state: "open", draft: false,
    mergeable: true, reviewsSatisfied: true, base: pull.base, currentBase, head: pull.head,
    headTree: head.tree, mergeCommit: pull.mergeCommit, mergeTree: merge.tree,
    mergeParents: Object.freeze([...merge.parents]) });
}
export function assertSameGitHubObservation(before: unknown, after: unknown): void {
  if (canonicalEvidenceJson(before) !== canonicalEvidenceJson(after)) throw new Error("GitHub observation changed");
}
export function validatePublishedCheck(input: unknown, policy: GitHubCheckPolicy, mergeCommit: string,
    externalId: string, phase: "in_progress" | "completed", checkId?: number): number {
  const value = object(input), app = object(value.app);
  if (!positive(value.id) || (checkId !== undefined && value.id !== checkId) ||
      app.id !== policy.appId || value.name !== TRUSTED_CHECK_NAME || value.head_sha !== mergeCommit ||
      value.external_id !== externalId || value.status !== phase ||
      (phase === "completed" ? value.conclusion !== "success" : value.conclusion !== null)) {
    throw new Error("GitHub check identity or state mismatch");
  }
  return value.id;
}

export type GitHubPublicationClaim = Readonly<{
  version: 1; target: MergeTarget; appId: number; head: string; mergeCommit: string; externalId: string;
}>;

export function normalizeGitHubPublicationClaim(input: unknown, target: MergeTarget, mergeCommit: string): GitHubPublicationClaim {
  const value = object(input);
  if (Object.keys(value).length !== 6 || value.version !== 1 ||
      canonicalEvidenceJson(value.target) !== canonicalEvidenceJson(target) ||
      !positive(value.appId) || sha(value.mergeCommit) !== sha(mergeCommit) ||
      sha(value.head) === mergeCommit || typeof value.externalId !== "string" ||
      !/^mach:[0-9a-f]{64}:[0-9a-f]{64}(?![\s\S])/.test(value.externalId)) {
    throw new Error("Invalid durable GitHub publication claim");
  }
  return { version: 1, target, appId: value.appId, head: sha(value.head), mergeCommit, externalId: value.externalId };
}

export function assertGitHubRepository(input: unknown, target: MergeTarget): void {
  const repo = object(input);
  if (repo.id !== target.repositoryId || typeof repo.full_name !== "string" ||
      repo.full_name.toLowerCase() !== target.repository) throw new Error("GitHub repository identity changed");
}

export function namedGitHubChecks(input: unknown, commit: string): Record<string, unknown>[] {
  const value = object(input);
  if (!Array.isArray(value.check_runs) || value.check_runs.length >= 100 ||
      value.total_count !== value.check_runs.length) throw new Error("Incomplete GitHub check inventory");
  const checks = value.check_runs.map(object);
  const ids = new Set<number>();
  for (const check of checks) {
    if (!positive(check.id) || ids.has(check.id) || typeof check.name !== "string" || sha(check.head_sha) !== commit) {
      throw new Error("Invalid GitHub check inventory");
    }
    ids.add(check.id);
  }
  return checks.filter(check => check.name === TRUSTED_CHECK_NAME);
}

export function assertNoNamedGitHubStatuses(input: unknown): void {
  if (!Array.isArray(input) || input.length >= 100) throw new Error("Incomplete GitHub status inventory");
  for (const entry of input) {
    const status = object(entry);
    if (typeof status.context !== "string" || status.context === TRUSTED_CHECK_NAME) {
      throw new Error("Conflicting GitHub commit status");
    }
  }
}

export function claimedGitHubCheck(checks: readonly Record<string, unknown>[], claim: GitHubPublicationClaim): number {
  if (checks.length !== 1) throw new Error("Unresolved or ambiguous claimed GitHub check");
  const check = checks[0];
  if (!check || !positive(check.id) || object(check.app).id !== claim.appId ||
      check.name !== TRUSTED_CHECK_NAME || check.head_sha !== claim.mergeCommit || check.external_id !== claim.externalId) {
    throw new Error("GitHub check does not match durable claim");
  }
  return check.id;
}

export function assertRevokedGitHubCheck(input: unknown, claim: GitHubPublicationClaim, id: number): void {
  const check = object(input);
  if (claimedGitHubCheck([check], claim) !== id || check.status !== "completed" || check.conclusion !== "failure") {
    throw new Error("GitHub check revocation not confirmed");
  }
}


export type DisposableMergePolicy = Readonly<{
  version: 1; mode: "disposable-one-shot"; mergerAppId: number;
  requiredChecks: readonly Readonly<{ context: string; appId: number }>[];
}>;
export function normalizeDisposableMergePolicy(input: unknown, checkPolicy: GitHubCheckPolicy): DisposableMergePolicy {
  const value = object(input);
  if (Object.keys(value).length !== 4 || value.version !== 1 || value.mode !== "disposable-one-shot" ||
      !positive(value.mergerAppId) || value.mergerAppId === checkPolicy.appId ||
      !Array.isArray(value.requiredChecks) || value.requiredChecks.length < 2 || value.requiredChecks.length > 32) {
    throw new Error("Invalid disposable merge policy");
  }
  const seen = new Set<string>();
  const checks = Array.from(value.requiredChecks, item => {
    const check = object(item);
    if (Object.keys(check).length !== 2 || typeof check.context !== "string" ||
        !/^[A-Za-z0-9_./ -]{1,128}(?![\s\S])/.test(check.context) ||
        seen.has(check.context) || !positive(check.appId) || check.appId === value.mergerAppId) {
      throw new Error("Invalid pinned required check");
    }
    seen.add(check.context);
    return Object.freeze({ context: check.context, appId: check.appId });
  });
  if (!checks.some(c => c.context === TRUSTED_CHECK_NAME && c.appId === checkPolicy.appId)) {
    throw new Error("Missing dedicated trusted check");
  }
  return Object.freeze({ version: 1, mode: "disposable-one-shot", mergerAppId: value.mergerAppId,
    requiredChecks: Object.freeze(checks) });
}
export function assertDisposableRepository(input: unknown, target: MergeTarget): void {
  assertGitHubRepository(input, target);
  const repo = object(input);
  // REST omits merge settings for some read-only credentials. When present,
  // they must not contradict the independently read GraphQL settings.
  if (object(repo.owner).type !== "Organization" || repo.private !== false || repo.archived !== false ||
      (repo.allow_auto_merge !== undefined && repo.allow_auto_merge !== false) ||
      (repo.allow_squash_merge !== undefined && repo.allow_squash_merge !== true)) {
    throw new Error("Unsupported disposable repository configuration");
  }
}

/** A complete, identity-bound GraphQL response is mandatory, even when
 * REST happens to expose the settings. Never infer defaults from omission. */
export function assertDisposableMergeSettings(input: unknown, target: MergeTarget): void {
  const envelope = object(input);
  if (envelope.errors !== undefined &&
      (!Array.isArray(envelope.errors) || envelope.errors.length !== 0)) {
    throw new Error("GitHub GraphQL merge settings query failed");
  }
  const repo = object(object(envelope.data).repository);
  if (repo.databaseId !== target.repositoryId || typeof repo.nameWithOwner !== "string" ||
      repo.nameWithOwner.toLowerCase() !== target.repository ||
      repo.autoMergeAllowed !== false || repo.squashMergeAllowed !== true) {
    throw new Error("Unsupported or incomplete GitHub GraphQL merge settings");
  }
}
export function assertExclusiveMergeProtection(input: unknown, policy: GitHubCheckPolicy, mergePolicy: DisposableMergePolicy): void {
  assertGitHubProtection(input, policy);
  const value = object(input), restrictions = object(value.restrictions), checks = object(value.required_status_checks);
  const reviews = object(value.required_pull_request_reviews);
  if (!Array.isArray(restrictions.users) || restrictions.users.length !== 0 ||
      !Array.isArray(restrictions.teams) || restrictions.teams.length !== 0 ||
      !Array.isArray(restrictions.apps) || restrictions.apps.length !== 1 ||
      object(restrictions.apps[0]).id !== mergePolicy.mergerAppId ||
      !enabled(value.block_creations) || !disabled(value.lock_branch) ||
      typeof reviews.required_approving_review_count !== "number" ||
      reviews.required_approving_review_count < policy.minimumReviews ||
      !Array.isArray(checks.contexts) || !Array.isArray(checks.checks)) {
    throw new Error("Exclusive merger or required review configuration not satisfied");
  }
  const expected = mergePolicy.requiredChecks.map(c => ({ context: c.context, app_id: c.appId })).sort((a,b) => a.context < b.context ? -1 : a.context > b.context ? 1 : 0);
  const actual = checks.checks.map(object).map(c => ({ context: c.context, app_id: c.app_id }));
  if (actual.some(c => typeof c.context !== "string" || !positive(c.app_id)) ||
      canonicalEvidenceJson(actual.sort((a,b) => String(a.context) < String(b.context) ? -1 : String(a.context) > String(b.context) ? 1 : 0)) !== canonicalEvidenceJson(expected) ||
      canonicalEvidenceJson([...checks.contexts].sort()) !== canonicalEvidenceJson(expected.map(c => c.context).sort())) {
    throw new Error("Required check set or source changed");
  }
}

export function allGitHubChecks(input: unknown, commit: string): Record<string, unknown>[] {
  // Reuse the strict inventory validation, including unique IDs and SHA.
  namedGitHubChecks(input, commit);
  const value = object(input);
  if (!Array.isArray(value.check_runs)) throw new Error("Missing check inventory");
  return value.check_runs.map(object);
}
export function assertDisposableChecks(headChecks: readonly Record<string, unknown>[],
    mergeChecks: readonly Record<string, unknown>[], headStatuses: unknown, mergeStatuses: unknown,
    claim: GitHubPublicationClaim, policy: DisposableMergePolicy): number {
  const contexts = new Set(policy.requiredChecks.map(c => c.context));
  for (const statuses of [headStatuses, mergeStatuses]) {
    if (!Array.isArray(statuses) || statuses.length >= 100) throw new Error("Incomplete GitHub status inventory");
    for (const item of statuses) {
      const status = object(item);
      if (typeof status.context !== "string" || contexts.has(status.context)) throw new Error("Conflicting required commit status");
    }
  }
  const trustedHead = headChecks.filter(c => c.name === TRUSTED_CHECK_NAME);
  const trustedMerge = mergeChecks.filter(c => c.name === TRUSTED_CHECK_NAME);
  if (trustedHead.length !== 0) throw new Error("Trusted check on HEAD is forbidden");
  const id = claimedGitHubCheck(trustedMerge, claim);
  if (trustedMerge[0]?.status !== "completed" || trustedMerge[0]?.conclusion !== "success") throw new Error("Claimed check is not successful");
  for (const required of policy.requiredChecks) {
    if (required.context === TRUSTED_CHECK_NAME) continue;
    const onMerge = mergeChecks.filter(c => c.name === required.context);
    const onHead = headChecks.filter(c => c.name === required.context);
    const selected = onMerge.length ? onMerge : onHead;
    // Be conservative about duplicates and conflicting states on either SHA.
    if (!selected.length || [...onMerge, ...onHead].some(c => object(c.app).id !== required.appId ||
        c.status !== "completed" || c.conclusion !== "success")) {
      throw new Error("Required ordinary check not successful: " + required.context);
    }
  }
  return id;
}
export function parseSquashMergeResponse(input: unknown): string {
  const value = object(input);
  if (value.merged !== true) throw new Error("GitHub merge not confirmed");
  return sha(value.sha);
}
export function assertMergedPull(input: unknown, target: MergeTarget, head: string, mergeCommit: string): void {
  const value = object(input), base = object(value.base), source = object(value.head);
  if (value.number !== target.pullNumber || value.state !== "closed" || value.merged !== true ||
      value.merge_commit_sha !== mergeCommit || base.ref !== target.baseRef ||
      source.sha !== head || object(base.repo).id !== target.repositoryId || object(source.repo).id !== target.repositoryId) {
    throw new Error("Merged PR observation mismatch");
  }
}


// P4d2c.2: v2 provider surface. No v1 contract changes or fallback.
export function assertHeadBoundGitHubProtection(input:unknown,policy:HeadBoundPolicy):void{
  const value=object(input),checks=object(value.required_status_checks),reviews=object(value.required_pull_request_reviews);
  const restrictions=object(value.restrictions);
  if(checks.strict!==true||!Array.isArray(checks.checks)||!Array.isArray(checks.contexts)||
      !enabled(value.enforce_admins)||!disabled(value.allow_force_pushes)||!disabled(value.allow_deletions)||
      !enabled(value.block_creations)||!disabled(value.lock_branch)||
      reviews.dismiss_stale_reviews!==true||reviews.require_last_push_approval!==true||
      !positive(reviews.required_approving_review_count)||reviews.required_approving_review_count<policy.minimumReviews||
      !noAllowances(reviews.bypass_pull_request_allowances)||!noAllowances(reviews.dismissal_restrictions)||
      !Array.isArray(restrictions.users)||restrictions.users.length!==0||
      !Array.isArray(restrictions.teams)||restrictions.teams.length!==0||
      !Array.isArray(restrictions.apps)||restrictions.apps.length!==1||
      object(restrictions.apps[0]).id!==policy.mergerAppId){
    throw new Error("Unsafe HEAD-bound GitHub protection");
  }
  const actual=checks.checks.map(object).map(c=>({context:c.context,appId:c.app_id}));
  if(actual.some(c=>typeof c.context!=="string"||!positive(c.appId))||
      canonicalEvidenceJson(actual.sort((a,b)=>String(a.context)<String(b.context)?-1:String(a.context)>String(b.context)?1:0))!==
        canonicalEvidenceJson(policy.requiredChecks)||
      canonicalEvidenceJson([...checks.contexts].sort())!==canonicalEvidenceJson(policy.requiredChecks.map(c=>c.context).sort())){
    throw new Error("HEAD-bound required check set or source changed");
  }
}
export type HeadBoundPublicationIntent=Readonly<{
  version:2;protocol:typeof HEAD_BOUND_PROTOCOL;target:MergeTarget;head:string;
  appId:number;requestId:string;contextDigest:string;externalId:string;expiresAtMs:number;policy:HeadBoundPolicy;
}>;
export function normalizeHeadBoundPublicationIntent(input:unknown,target:MergeTarget,head:string):HeadBoundPublicationIntent{
  const value=object(input);
  const policy=normalizeHeadBoundPolicy(value.policy);
  if(Object.keys(value).length!==10||value.version!==2||value.protocol!==HEAD_BOUND_PROTOCOL||
      canonicalEvidenceJson(normalizeMergeTarget(value.target))!==canonicalEvidenceJson(target)||
      sha(value.head)!==sha(head)||!positive(value.appId)||value.appId!==policy.verifierAppId||!positive(value.expiresAtMs)||
      typeof value.requestId!=="string"||!/^[0-9a-f]{64}(?![\s\S])/.test(value.requestId)||
      typeof value.contextDigest!=="string"||!/^[0-9a-f]{64}(?![\s\S])/.test(value.contextDigest)||
      value.externalId!=="mach:head-v2:"+value.requestId+":"+value.contextDigest){
    throw new Error("Invalid durable HEAD-bound publication intent");
  }
  return Object.freeze({version:2,protocol:HEAD_BOUND_PROTOCOL,target,head,appId:value.appId,
    requestId:value.requestId,contextDigest:value.contextDigest,externalId:value.externalId,expiresAtMs:value.expiresAtMs,policy});
}
export function headBoundPublicationIntent(claim:HeadBoundClaim,policy:HeadBoundPolicy):HeadBoundPublicationIntent{
  const r=claim.registration;
  return normalizeHeadBoundPublicationIntent({version:2,protocol:HEAD_BOUND_PROTOCOL,target:r.target,head:r.head,
    appId:policy.verifierAppId,requestId:r.requestId,contextDigest:r.contextDigest,externalId:claim.externalId,
    expiresAtMs:r.expiresAtMs,policy},r.target,r.head);
}
export function headBoundCheckId(input:unknown,intent:HeadBoundPublicationIntent):number{
  const c=object(input);
  if(!positive(c.id)||object(c.app).id!==intent.appId||c.name!==HEAD_BOUND_CHECK_NAME||
    c.head_sha!==intent.head||c.external_id!==intent.externalId){
    throw new Error("HEAD-bound check identity does not match durable intent");
  }
  return c.id;
}
export function assertHeadBoundCheckState(input:unknown,intent:HeadBoundPublicationIntent,
    phase:"in_progress"|"success"|"failure",id?:number):number{
  const checkId=headBoundCheckId(input,intent),c=object(input);
  if((id!==undefined&&checkId!==id)||
    (phase==="in_progress"?(c.status!=="in_progress"||c.conclusion!==null):
      (c.status!=="completed"||c.conclusion!==phase)))throw new Error("HEAD-bound check state mismatch");
  return checkId;
}
export function headBoundInventory(input:unknown,statuses:unknown,revision:string):Record<string,unknown>[]{
  const checks=allGitHubChecks(input,revision);
  if(!Array.isArray(statuses)||statuses.length>=100)throw new Error("Incomplete HEAD-bound status inventory");
  for(const item of statuses){
    const status=object(item);
    if(typeof status.context!=="string"||status.context===HEAD_BOUND_CHECK_NAME||status.context===TRUSTED_CHECK_NAME)
      throw new Error("Conflicting HEAD-bound commit status");
  }
  if(checks.some(c=>c.name===TRUSTED_CHECK_NAME))throw new Error("Conflicting v1 trusted check");
  return checks;
}
