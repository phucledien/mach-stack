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
