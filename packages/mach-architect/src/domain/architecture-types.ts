export const analysisIds = ["dependency-graph", "typescript-import-checks", "typescript-purity-heuristics", "all-test-sources", "all-build-variants"] as const;
export type AnalysisId = typeof analysisIds[number];
export type DiagnosticCode = "ARCH-000" | "ARCH-001" | "ARCH-002" | "ARCH-003" | "ARCH-004" | "ARCH-005" | "ARCH-006" | "ARCH-007" | "ARCH-008";
export type SourceLocation = Readonly<{ file: string; line: number; column: number }>;
export type ArchitectureNode = Readonly<{ kind: "file" | "package"; path: string }>;
export type DependencyEdge = Readonly<{ from: ArchitectureNode; to: ArchitectureNode; specifier: string; location?: SourceLocation | undefined }>;
export type Diagnostic = { code: DiagnosticCode; message: string; file: string | null; line: number | null; column: number | null };
export type Observation = { kind: "unit"; unit: ArchitectureNode } | { kind: "dependency"; edge: DependencyEdge } | { kind: "diagnostic"; diagnostic: Diagnostic };
export type GraphEdge = { from: string; to: string };
export type Graph = { files: string[]; edges: GraphEdge[] };
export type DebtOccurrence = GraphEdge & { specifier: string; index: number };
export type ArchitectureReport = Graph & { errors: string[]; diagnostics: Diagnostic[] };
export type DebtReport = ArchitectureReport & { debt: DebtOccurrence[]; policyFingerprint: string };
export type LayerEvaluator = Readonly<{
  fingerprint: () => string;
  // Extra requirements from a composed policy; native defaults always remain mandatory.
  requiredAnalyses?: readonly AnalysisId[];
  isPure: (node: ArchitectureNode) => boolean;
  inspectNode: (node: ArchitectureNode) => Diagnostic | undefined;
  inspectEdge: (edge: DependencyEdge) => Diagnostic | undefined;
}>;
export type Digest = (value: unknown) => string;

export function finding(code: DiagnosticCode, message: string, file: string | null, location?: SourceLocation): Diagnostic {
  return { code, message, file, line: location?.line ?? null, column: location?.column ?? null };
}
