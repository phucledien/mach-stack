import { canonicalEvidenceJson } from "./trusted-evidence.ts";
import type { MergeObservation, MergeTarget } from "./merge-eligibility.ts";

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
