import type { Digest, RunGates } from "./verification.ts";
import type { EvidenceKind, FileEvidence } from "../domain/verification-types.ts";

export type ReceiptIO = Readonly<{
  git: (root: string, ...args: string[]) => string;
  realpath: (root: string) => string;
  digest: Digest;
  capture: (root: string, paths: string[], kind: EvidenceKind) => FileEvidence[];
  runGates: RunGates;
}>;
