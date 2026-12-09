import type { Gate } from "../domain/gate-manifest.ts";
import type { GateResult, RunReport } from "../domain/verification-types.ts";
export type { CapturedStream, FailureStatus, GateStatus, PassedGate, FailedGate, GateResult, RunReport, ProfileName, ProfileSelection, ProfileEvidence, VerificationPlan, ToolVersion, EvidenceKind, FileEvidence } from "../domain/verification-types.ts";

// Use the native cancellation contract at the process port. Core only reads aborted.
export type Cancellation = Readonly<Pick<AbortSignal, "aborted" | "addEventListener" | "removeEventListener">>;
export type RunOptions = Readonly<{ signal?: Cancellation | undefined }>;
export type RunGates = (root: string, manifest: unknown, options?: RunOptions) => Promise<RunReport>;
export type RunnerIO = Readonly<{
  realpath: (root: string) => string;
  isDirectory: (root: string) => boolean;
  execute: (root: string, gate: Gate, signal: Cancellation | undefined) => Promise<GateResult>;
}>;
export type Digest = (value: unknown) => string;
