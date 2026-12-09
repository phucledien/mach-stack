// Composition facade for repository CLI entrypoints; not embedded in generated projects.
export { checkArchitecture, createDeclarativeLayerEvaluator } from "./adapters/node/check.ts";
export { applyBaseline, previewBaseline } from "./adapters/node/node-baseline.ts";
export { formatGraph } from "./adapters/node/node-graph.ts";
export { explainDiagnostic } from "./domain/diagnostics.ts";
export { checkSelfArchitecture } from "./adapters/node/self-check.ts";
