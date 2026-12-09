// Pure architecture contract for language observers; does not load compiler or native I/O.
export { finding } from "./domain/architecture-types.ts";
export type { ArchitectureNode, SourceLocation, DiagnosticCode, Diagnostic, DependencyEdge, Observation, GraphEdge, Graph, DebtOccurrence, ArchitectureReport, DebtReport, LayerEvaluator, Digest } from "./domain/architecture-types.ts";
export { createLayerEvaluator } from "./domain/policy.ts";
