import type { GateManifest } from "./gate-manifest.ts";

export type CapturedStream = { text: string; truncated: boolean };
export type FailureStatus = "failed" | "infrastructure-error" | "timed-out" | "canceled" | "skipped";
export type GateStatus = "passed" | FailureStatus;
type BaseResult = { id: string; stdout: CapturedStream; stderr: CapturedStream };
export type PassedGate = BaseResult & { status: "passed"; exitCode: 0; signal: null };
export type FailedGate = BaseResult & { status: FailureStatus; exitCode: number | null; signal: string | null; message?: string };
export type GateResult = PassedGate | FailedGate;
export type RunReport = { version: 1; status: "passed"; gates: PassedGate[] } |
  { version: 1; status: "failed"; gates: GateResult[] };

export type ProfileName = "minimal" | "standard" | "strict";
export type ProfileSelection = Readonly<{ name: string; requirements: unknown }>;
export type ProfileEvidence = Readonly<{ name: ProfileName; policyDigest: string }>;
export type VerificationPlan = { manifest: GateManifest; profile?: ProfileEvidence };
export type ToolVersion = Readonly<{ id: string; version: string }>;
export type EvidenceKind = "input" | "artifact";
export type FileEvidence = Readonly<{ path: string; bytes: number; sha256: string }>;
