// Pure public entrypoint. Importing this module does not load native adapters.
export { normalizeManifest } from "./domain/gate-manifest.ts";
export type { Gate, GateManifest } from "./domain/gate-manifest.ts";
export type { GateResult, RunReport, ProfileSelection, ProfileEvidence, VerificationPlan, FileEvidence, ToolVersion } from "./domain/verification-types.ts";
export { authorizeProtectedChanges } from "./domain/protected-ownership.ts";
export type { OwnershipDecision, ProtectedChange } from "./domain/protected-ownership.ts";
