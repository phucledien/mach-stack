// Configured Node-facing facade; native operations remain behind the adapters.
export { runGates } from "./adapters/node/runner.ts";
export { planFor } from "./adapters/node/profiles.ts";
export { localScopePlan } from "./adapters/node/local-scope.ts";
export { issueReceipt, checkReceipt, checkReceiptWithTools } from "./adapters/node/receipt.ts";
export { captureFileEvidence } from "./adapters/node/artifacts.ts";
export { observeTools } from "./adapters/node/tools.ts";
export type { RunOptions } from "./ports/verification.ts";
export type { Receipt, VerifiedReceipt, ReceiptOptions } from "./operations/receipt.ts";
export type { ScopePlan } from "./operations/local-scope.ts";
export { checkProtectedChanges } from "./adapters/node/local-scope.ts";
export { stageProtectedCandidate } from "./adapters/node/protected-snapshot.ts";
export type { SnapshotRequest, SnapshotResult } from "./adapters/node/protected-snapshot.ts";
export { runIsolatedRequiredGates } from "./adapters/node/isolated-gates.ts";
export type { IsolatedRequest, IsolatedResult } from "./adapters/node/isolated-gates.ts";
export type { IsolationProfile } from "./domain/isolated-gates.ts";
export { issueTrustedEvidence, verifyTrustedEvidence } from "./adapters/node/trusted-evidence.ts";
export type { EvidenceInfrastructure, TrustedEvidenceIssue } from "./adapters/node/trusted-evidence.ts";
export type { TrustedEvidence, TrustedEvidencePayload } from "./domain/trusted-evidence.ts";
export { registerMergeRequest, consumeMergeEligibility } from "./adapters/node/merge-eligibility.ts";
export type { MergeObserver, MergeEligibility } from "./adapters/node/merge-eligibility.ts";
export type { MergeTarget, MergeRegistration, MergeObservation } from "./domain/merge-eligibility.ts";
export { publishGitHubTrustedCheck, revokeGitHubTrustedCheck, mergeGitHubDisposableCandidate, observeDisposableGitHubRepository, githubTransportError } from "./adapters/node/github-checks.ts";
export type { GitHubTokens, CurrentEvidenceAuthority, GitHubCheckPublication, GitHubDisposableTokens, GitHubDisposableMergeResult } from "./adapters/node/github-checks.ts";
export type { GitHubCheckPolicy, DisposableMergePolicy } from "./domain/github-checks.ts";

// Inactive v2 contract primitives only; no provider activation.
export { registerHeadBoundRequest, consumeHeadBoundAuthorization, revalidateHeadBoundAuthorization } from "./adapters/node/merge-eligibility.ts";
export type { HeadBoundAuthority, HeadBoundRegistrationResult } from "./adapters/node/merge-eligibility.ts";
export type { HeadBoundPolicy, HeadBoundRegistration, HeadBoundClaim } from "./domain/merge-eligibility.ts";

// Inactive v2 publication/revocation; no production activation or merge.
export { publishGitHubHeadBoundCheck, revokeGitHubHeadBoundCheck } from "./adapters/node/github-checks.ts";
export type { HeadBoundGitHubPublication, HeadBoundGitHubRevocation } from "./adapters/node/github-checks.ts";

// Explicit disposable v2 controller; no CLI or protection activation.
export { mergeGitHubHeadBoundCandidate } from "./adapters/node/github-checks.ts";
export type { HeadBoundGitHubMerge } from "./adapters/node/github-checks.ts";

// Reviewed read-only authority helpers for the inactive disposable v2 runner.
export { canonicalEvidenceJson } from "./domain/trusted-evidence.ts";
export { assertHeadBoundGitHubProtection } from "./domain/github-checks.ts";

// Exact provider-read publication revalidation for separately approved probes.
export { inspectGitHubHeadBoundPublication } from "./adapters/node/github-checks.ts";
export type { HeadBoundPublishedObservation } from "./adapters/node/github-checks.ts";
