import type { AnalysisId, ObservationEnvelopeV1 } from "@mach-stack/architect/core";
import { requireObservationAnalyses } from "@mach-stack/architect/core";

export function observationContractFixture(envelope: ObservationEnvelopeV1, input: unknown): void {
  // @ts-expect-error unknown versions are not v1
  const version: ObservationEnvelopeV1 = { ...envelope, schemaVersion: 2 };
  // @ts-expect-error analysis vocabulary is closed
  const analysis: AnalysisId = "universal-purity";
  // @ts-expect-error coverage must include every known analysis
  const coverage: ObservationEnvelopeV1 = { ...envelope, coverage: { "dependency-graph": "complete" } };
  // @ts-expect-error incompatible scope for Go
  const scope: ObservationEnvelopeV1 = { ...envelope, language: "go", adapter: { id: "local-package-graph", version: "0.1.0" }, scope: "selected-typescript-sources" };
  // @ts-expect-error JSON input must be validated, not assigned to the envelope
  const unvalidated: ObservationEnvelopeV1 = input;
  // @ts-expect-error caller cannot request unknown analysis IDs
  requireObservationAnalyses(input, ["unknown"]);
  void [version, analysis, coverage, scope, unvalidated];
}
