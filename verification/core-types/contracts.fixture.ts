import type { GenerationIO } from "../../packages/create-mach/src/generation-core.ts";
import type { Gate, GateManifest } from "../../packages/mach-verify/src/gate-manifest.ts";
import type { SpecResult } from "../../packages/mach-spec/src/spec-types.ts";

export function typeFixture(result: SpecResult, fs: GenerationIO): void {
  // @ts-expect-error gate argv cannot be empty
  const gate: Gate = { id: "build", argv: [], cwd: ".", timeoutMs: 10 };
  // @ts-expect-error schema version is literal
  const manifest: GateManifest = { version: 2, gates: [] };
  if (result.status === "valid") {
    // @ts-expect-error valid result has no diagnostics
    void result.diagnostics;
  } else {
    // @ts-expect-error invalid result has no specId
    void result.specId;
  }
  // @ts-expect-error file contents must be text
  fs.writeExclusive("x", 123);
  void [gate, manifest];
}

import type { GateResult, RunReport, VerificationPlan } from "../../packages/mach-verify/src/verify-types.ts";
import type { Receipt, VerifiedReceipt } from "../../packages/mach-verify/src/receipt.ts";

export function verifyTypeFixture(report: RunReport, receipt: Receipt, checked: VerifiedReceipt, plan: VerificationPlan): void {
  // @ts-expect-error successful gate cannot have a nonzero exit code
  const bad: GateResult = { id: "build", status: "passed", exitCode: 1, signal: null, stdout: { text: "", truncated: false }, stderr: { text: "", truncated: false } };
  if (report.status === "passed") {
    for (const gate of report.gates) {
      const zero: 0 = gate.exitCode;
      // @ts-expect-error passing gate cannot have an error message
      void gate.message;
      void zero;
    }
  }
  // @ts-expect-error unverified report is not a verified receipt
  const invalid: VerifiedReceipt = receipt;
  // @ts-expect-error profile name is a closed union
  const invalidPlan: VerificationPlan = { manifest: plan.manifest, profile: { name: "fast", policyDigest: "" } };
  void [bad, checked, invalid, invalidPlan];
}

import type { ArchitectureNode, Diagnostic, Observation, LayerEvaluator } from "../../packages/mach-architect/src/architecture-types.ts";
import type { SyntaxEvent } from "../../languages/typescript/adapter/typescript-observer.ts";

export function architectureTypeFixture(policy: LayerEvaluator, observation: Observation): void {
  // @ts-expect-error architecture node kind is a closed union
  const badNode: ArchitectureNode = { kind: "archive", path: "domain" };
  // @ts-expect-error a diagnostic requires its source location fields
  const incomplete: Diagnostic = { code: "ARCH-001", message: "bad" };
  // @ts-expect-error an import syntax event must have a specifier
  const badEvent: SyntaxEvent = { kind: "import", location: { file: "a.ts", line: 1, column: 1 } };
  if (observation.kind === "unit") {
    policy.inspectNode(observation.unit);
    // @ts-expect-error unit observations do not contain dependency edges
    void observation.edge;
  }
  void [badNode, incomplete, badEvent];
}
