import type { ArchitectureNode, DiagnosticCode, Diagnostic, Observation, SourceLocation, ObservationEnvelopeV1 } from "@mach-stack/architect/core";

export type SyntaxEvent =
  | { kind: "import"; specifier: string; location: SourceLocation }
  | { kind: "diagnostic"; code: DiagnosticCode; message: string; location: SourceLocation };

export type ImportResolution =
  | { kind: "external" }
  | { kind: "candidate"; file: string | null; external: boolean };

export type ObserverIO = Readonly<{
  sourceFiles: () => string[];
  relative: (file: string) => string;
  resolveImport: (specifier: string, from: string) => ImportResolution;
  scan: (file: string, relative: string, pure: boolean) => SyntaxEvent[];
  allowUnobserved?: (owner: ArchitectureNode, specifier: string, resolution: ImportResolution) => boolean;
}>;
type Finding = (code: DiagnosticCode, message: string, file: string | null, location?: SourceLocation) => Diagnostic;

export function observeTypeScriptCore(io: ObserverIO, additionallyPure: (node: ArchitectureNode) => boolean | undefined, finding: Finding) {
  const sourceFiles = io.sourceFiles().sort();
  const inventory = new Map<string, ArchitectureNode>(sourceFiles.map((file) => [file, { kind: "file", path: io.relative(file) }]));
  const records: Observation[] = [], graph = new Map<string, string[]>();
  if (sourceFiles.length === 0)
    records.push({ kind: "diagnostic", diagnostic: finding("ARCH-000", "Architecture: no TypeScript sources found", null) });
  for (const [absolute, owner] of inventory) {
    const from = owner.path;
    const targets: string[] = [];
    graph.set(from, targets);
    records.push({ kind: "unit", unit: owner });
    const pure = from.includes("/domain/") || from.startsWith("kernel/") || additionallyPure(owner) === true;
    for (const event of io.scan(absolute, from, pure)) {
      if (event.kind === "diagnostic") {
        records.push({ kind: "diagnostic", diagnostic: finding(event.code, event.message, from, event.location) });
        continue;
      }
      const spec = event.specifier;
      const resolution = io.resolveImport(spec, absolute);
      const target = resolution.kind === "candidate" && resolution.file ? inventory.get(resolution.file) : undefined;
      // An explicit host policy can allow known non-source imports, never observed source edges.
      if (!target && io.allowUnobserved?.(owner, spec, resolution)) continue;
      if (resolution.kind === "external" || (resolution.kind === "candidate" && resolution.external && !target)) {
        records.push({ kind: "diagnostic", diagnostic: finding("ARCH-002", `${from}: external/alias import ${spec} is not in starter allowlist`, from, event.location) });
      } else if (!target) {
        records.push({ kind: "diagnostic", diagnostic: finding("ARCH-003", `${from}: unresolved/outside source ${spec}`, from, event.location) });
      } else {
        targets.push(target.path);
        records.push({ kind: "dependency", edge: { from: owner, to: target, specifier: spec, location: event.location } });
      }
    }
  }
  // The legacy records/graph remain available for compatibility. Production evaluation
  // consumes the envelope, with the record-kind sequence preserving AST encounter order.
  const coverage = sourceFiles.length === 0 ? "failed" : "complete";
  const envelope: ObservationEnvelopeV1 = {
    schemaVersion: 1,
    language: "typescript",
    adapter: { id: "source-ast", version: "0.1.0" },
    scope: "selected-typescript-sources",
    supportedAnalyses: ["dependency-graph", "typescript-import-checks", "typescript-purity-heuristics"],
    coverage: {
      "dependency-graph": coverage,
      "typescript-import-checks": coverage,
      "typescript-purity-heuristics": coverage,
      "all-test-sources": "unsupported",
      "all-build-variants": "unsupported",
    },
    nodes: records.flatMap((record) => record.kind === "unit" ? [record.unit] : []),
    edges: records.flatMap((record) => record.kind === "dependency" ? [record.edge] : []),
    diagnostics: records.flatMap((record) => record.kind === "diagnostic" ? [record.diagnostic] : []),
  };
  return { records, graph, envelope, order: records.map((record) => record.kind) };
}
