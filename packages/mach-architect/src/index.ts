// Pure architecture contract for language observers; does not load compiler or native I/O.
export { finding } from "./domain/architecture-types.ts";
export type { ArchitectureNode, SourceLocation, DiagnosticCode, Diagnostic, DependencyEdge, Observation, GraphEdge, Graph, DebtOccurrence, ArchitectureReport, DebtReport, LayerEvaluator, Digest } from "./domain/architecture-types.ts";
export { createLayerEvaluator } from "./domain/policy.ts";
export { parseObservationEnvelope, requireObservationAnalyses } from "./domain/observation-contract.ts";
export type { AnalysisId, AnalysisCoverage, ObservationEnvelopeV1 } from "./domain/observation-contract.ts";
