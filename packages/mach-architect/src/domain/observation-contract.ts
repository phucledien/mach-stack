import type { ArchitectureNode, DependencyEdge, Diagnostic, DiagnosticCode, SourceLocation } from "./architecture-types.ts";

const analysisIds = ["dependency-graph", "typescript-import-checks", "typescript-purity-heuristics", "all-test-sources", "all-build-variants"] as const;
const statuses = ["complete", "partial", "failed", "unsupported"] as const;
const codes = ["ARCH-000", "ARCH-001", "ARCH-002", "ARCH-003", "ARCH-004", "ARCH-005", "ARCH-006", "ARCH-007", "ARCH-008"] as const satisfies readonly DiagnosticCode[];

export type AnalysisId = typeof analysisIds[number];
export type AnalysisCoverage = typeof statuses[number];
type Identity =
  | Readonly<{ language: "typescript"; adapter: Readonly<{ id: "source-ast"; version: string }>; scope: "selected-typescript-sources" }>
  | Readonly<{ language: "go"; adapter: Readonly<{ id: "local-package-graph"; version: string }>; scope: "active-go-packages" }>;

export type ObservationEnvelopeV1 = Identity & Readonly<{
  schemaVersion: 1;
  supportedAnalyses: readonly AnalysisId[];
  coverage: Readonly<Record<AnalysisId, AnalysisCoverage>>;
  nodes: readonly ArchitectureNode[];
  edges: readonly DependencyEdge[];
  diagnostics: readonly Readonly<Diagnostic>[];
}>;

function reject(message: string): never {
  throw new Error("Invalid observation contract: " + message);
}

function object(value: unknown, fields: readonly string[], label: string, optional: readonly string[] = []): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) reject(label + " must be an object");
  const record = value as Record<string, unknown>;
  for (const field of fields) {
    if (!Object.hasOwn(record, field) && !optional.includes(field)) reject(label + " missing " + field);
  }
  for (const field of Object.keys(record)) {
    if (!fields.includes(field)) reject(label + " unknown field " + field);
  }
  return record;
}

function array(value: unknown, label: string): readonly unknown[] {
  if (!Array.isArray(value)) reject(label + " must be an array");
  return value;
}

function oneOf<T extends string>(value: unknown, choices: readonly T[], label: string): T {
  for (const choice of choices) if (value === choice) return choice;
  return reject(label + " has unknown value");
}

function nonempty(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) reject(label + " must be nonempty text");
  return value;
}

function relativePath(value: unknown, label: string, allowRoot = false): string {
  const path = nonempty(value, label);
  if (allowRoot && path === ".") return path;
  if (/[\u0000-\u001f\u007f\\]/.test(path) || /^[A-Za-z]:/.test(path) ||
      path.split("/").some((part) => part === "" || part === "." || part === ".."))
    reject(label + " must be a normalized relative path");
  return path;
}

function position(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) reject(label + " must be a positive safe integer");
  return value;
}

function node(value: unknown, kind: ArchitectureNode["kind"]): ArchitectureNode {
  const input = object(value, ["kind", "path"], "node");
  if (input.kind !== kind) reject("node kind does not match language");
  return { kind, path: relativePath(input.path, "node.path", kind === "package") };
}

function location(value: unknown): SourceLocation {
  const input = object(value, ["file", "line", "column"], "location");
  return { file: relativePath(input.file, "location.file"), line: position(input.line, "location.line"), column: position(input.column, "location.column") };
}

function diagnostic(value: unknown, kind: ArchitectureNode["kind"]): Diagnostic {
  const input = object(value, ["code", "message", "file", "line", "column"], "diagnostic");
  const code = oneOf(input.code, codes, "diagnostic.code");
  const message = nonempty(input.message, "diagnostic.message");
  const file = input.file === null ? null : relativePath(input.file, "diagnostic.file", kind === "package");
  if (input.line === null && input.column === null) return { code, message, file, line: null, column: null };
  if (file === null || file === ".") reject("diagnostic positions require a source file");
  return { code, message, file, line: position(input.line, "diagnostic.line"), column: position(input.column, "diagnostic.column") };
}

function identity(input: Record<string, unknown>): Identity {
  const adapter = object(input.adapter, ["id", "version"], "adapter");
  const version = nonempty(adapter.version, "adapter.version");
  if (version.length > 32 || !/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?![\s\S])/.test(version))
    reject("adapter.version must be a numeric major.minor.patch");
  if (input.language === "typescript" && adapter.id === "source-ast" && input.scope === "selected-typescript-sources")
    return { language: "typescript", adapter: { id: "source-ast", version }, scope: "selected-typescript-sources" };
  if (input.language === "go" && adapter.id === "local-package-graph" && input.scope === "active-go-packages")
    return { language: "go", adapter: { id: "local-package-graph", version }, scope: "active-go-packages" };
  return reject("unknown or inconsistent language, adapter and scope");
}

/** Validate decoded JSON and return a fresh normalized envelope. Not an authenticity check. */
export function parseObservationEnvelope(input: unknown): ObservationEnvelopeV1 {
  const value = object(input, ["schemaVersion", "language", "adapter", "scope", "supportedAnalyses", "coverage", "nodes", "edges", "diagnostics"], "envelope");
  if (value.schemaVersion !== 1) reject("expected schemaVersion 1");
  const owner = identity(value);
  const allowed: readonly AnalysisId[] = owner.language === "typescript"
    ? ["dependency-graph", "typescript-import-checks", "typescript-purity-heuristics"] : ["dependency-graph"];
  const supportedAnalyses = array(value.supportedAnalyses, "supportedAnalyses").map((item) => oneOf(item, analysisIds, "analysis"));
  const supported = new Set(supportedAnalyses);
  if (supported.size !== supportedAnalyses.length || supportedAnalyses.some((id) => !allowed.includes(id)))
    reject("duplicate or unsupported adapter capability");
  const rawCoverage = object(value.coverage, analysisIds, "coverage");
  const coverage = {
    "dependency-graph": oneOf(rawCoverage["dependency-graph"], statuses, "dependency-graph"),
    "typescript-import-checks": oneOf(rawCoverage["typescript-import-checks"], statuses, "typescript-import-checks"),
    "typescript-purity-heuristics": oneOf(rawCoverage["typescript-purity-heuristics"], statuses, "typescript-purity-heuristics"),
    "all-test-sources": oneOf(rawCoverage["all-test-sources"], statuses, "all-test-sources"),
    "all-build-variants": oneOf(rawCoverage["all-build-variants"], statuses, "all-build-variants"),
  };
  for (const id of analysisIds) {
    if (supported.has(id) === (coverage[id] === "unsupported")) reject("inconsistent coverage for " + id);
    if (id !== "dependency-graph" && coverage[id] === "complete" && coverage["dependency-graph"] !== "complete")
      reject("complete analysis requires complete dependency inventory");
  }

  const kind = owner.language === "typescript" ? "file" : "package";
  const nodes = array(value.nodes, "nodes").map((item) => node(item, kind));
  const inventory = new Map<string, ArchitectureNode>();
  for (const item of nodes) {
    if (inventory.has(item.path)) reject("duplicate node " + item.path);
    inventory.set(item.path, item);
  }
  if (coverage["dependency-graph"] === "complete" && nodes.length === 0) reject("complete graph requires a nonempty inventory");
  const edges = array(value.edges, "edges").map((item): DependencyEdge => {
    const edge = object(item, ["from", "to", "specifier", "location"], "edge", ["location"]);
    const from = inventory.get(node(edge.from, kind).path);
    const to = inventory.get(node(edge.to, kind).path);
    if (!from || !to) reject("dangling dependency reference");
    const specifier = nonempty(edge.specifier, "edge.specifier");
    if (!Object.hasOwn(edge, "location")) return { from, to, specifier };
    const observed = location(edge.location);
    if (kind === "file" ? observed.file !== from.path : from.path !== "." && !observed.file.startsWith(from.path + "/"))
      reject("edge location is outside its source node");
    return { from, to, specifier, location: observed };
  });
  if (coverage["dependency-graph"] === "unsupported" && (nodes.length || edges.length))
    reject("unsupported graph cannot contain graph observations");

  const diagnostics = array(value.diagnostics, "diagnostics").map((item) => diagnostic(item, kind));
  return { schemaVersion: 1, ...owner, supportedAnalyses, coverage, nodes, edges, diagnostics };
}

/** Coverage is a necessary precondition only; findings and policy still require evaluation. */
export function requireObservationAnalyses(input: unknown, required: readonly AnalysisId[]): ObservationEnvelopeV1 {
  const envelope = parseObservationEnvelope(input);
  if (!Array.isArray(required) || !required.length) reject("required analysis list must be nonempty");
  for (const item of required) {
    const id = oneOf(item, analysisIds, "required analysis");
    if (envelope.coverage[id] !== "complete")
      throw new Error("Required analysis " + id + " is " + envelope.coverage[id]);
  }
  return envelope;
}
