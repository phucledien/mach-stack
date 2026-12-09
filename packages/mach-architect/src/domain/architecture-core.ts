import { finding } from "./architecture-types.ts";
import { parseObservationEnvelope, requireObservationAnalyses } from "./observation-contract.ts";
import type { ArchitectureReport, DebtReport, DebtOccurrence, Diagnostic, LayerEvaluator, Observation } from "./architecture-types.ts";

function allowedByStarter(from: string, to: string): boolean {
  const [a,m,area]=from.split('/'), [b,n,target]=to.split('/');
  if(a==='kernel') return b==='kernel';
  if(a==='platform') return b==='platform'||b==='kernel';
  if(a==='app') return b!=='modules'||['index.ts','wiring.ts'].includes(target ?? "");
  if(a==='workflows') return b==='kernel'||b==='workflows'||(b==='modules'&&target==='index.ts');
  if(a!=='modules') return false;
  if(b==='kernel') return true;
  if(b==='platform') return area==='adapters';
  if(b!=='modules'||m!==n) return false;
  if(area==='domain') return target==='domain';
  if(area==='ports') return target==='domain'||target==='ports';
  if(area==='operations') return ['domain','ports','operations','contract.ts'].includes(target ?? "");
  if(area==='adapters') return ['domain','ports','adapters'].includes(target ?? "");
  if(area==='contract.ts') return target==='domain';
  if(area==='index.ts') return ['contract.ts','domain'].includes(target ?? "");
  if(area==='orders.ts') return ['contract.ts','ports','operations'].includes(target ?? "");
  return true; // wiring and other module-local files; explicit rules for sensitive zones above
}

export function cycleDiagnostics(graph: ReadonlyMap<string, readonly string[]>): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const visited = new Set<string>(), active = new Set<string>();
  function dfs(node: string, trail: string[] = []): void {
    if (active.has(node)) {
      diagnostics.push(finding("ARCH-006", `cycle: ${[...trail, node].join(" -> ")}`, node));
      return;
    }
    if (visited.has(node)) return;
    active.add(node);
    for (const next of graph.get(node) ?? []) dfs(next, [...trail, node]);
    active.delete(node);
    visited.add(node);
  }
  for (const node of graph.keys()) dfs(node);
  return diagnostics;
}

function evaluateArchitectureCore(records: readonly Observation[], graph: ReadonlyMap<string, readonly string[]>,
  layerPolicy: LayerEvaluator | null, collectDebt: boolean): ArchitectureReport | DebtReport {
  if (collectDebt && !layerPolicy) throw new Error("Baseline requires an explicit --policy");
  const diagnostics: Diagnostic[] = [], debt: DebtOccurrence[] = [];
  for (const record of records) {
    let diagnostic: Diagnostic | undefined;
    if (record.kind === "diagnostic") diagnostic = record.diagnostic;
    else if (record.kind === "unit") diagnostic = layerPolicy?.inspectNode(record.unit);
    else {
      const { from, to, specifier, location } = record.edge;
      if (layerPolicy) diagnostic = layerPolicy.inspectEdge(record.edge);
      else if (!allowedByStarter(from.path, to.path))
        diagnostic = finding("ARCH-001", `${from.path} -> ${to.path}: forbidden dependency`, from.path, location);
      if (diagnostic?.code === "ARCH-001" && collectDebt) debt.push({ from: from.path, to: to.path, specifier, index: diagnostics.length });
    }
    if (diagnostic) diagnostics.push(diagnostic);
  }
  diagnostics.push(...cycleDiagnostics(graph));
  const report: ArchitectureReport = {
    files: [...graph.keys()],
    edges: [...graph].flatMap(([from, to]) => [...new Set(to)].sort().map((target) => ({ from, to: target }))),
    errors: [...new Set(diagnostics.map(({ message }) => message))],
    diagnostics,
  };
  return collectDebt && layerPolicy ? { ...report, debt, policyFingerprint: layerPolicy.fingerprint() } : report;
}

// Legacy fixture helper has no envelope, so cannot certify composed policy requirements.
export function evaluateArchitecture(records: readonly Observation[], graph: ReadonlyMap<string, readonly string[]>,
  layerPolicy: LayerEvaluator | null, collectDebt: boolean): ArchitectureReport | DebtReport {
  if (layerPolicy?.requiredAnalyses !== undefined) throw new Error("Composed policy requires a validated observation envelope");
  return evaluateArchitectureCore(records, graph, layerPolicy, collectDebt);
}

// Required analyses are fixed by this trusted TypeScript evaluation entrypoint,
// never selected by the observer's supportedAnalyses or by project configuration.
const requiredTypeScriptAnalyses = ["dependency-graph", "typescript-import-checks", "typescript-purity-heuristics"] as const;

/** Validate actual observer output before using any node/edge in policy evaluation. */
export function evaluateTypeScriptObservation(input: unknown, order: readonly Observation["kind"][],
  layerPolicy: LayerEvaluator | null, collectDebt: boolean): ArchitectureReport | DebtReport {
  const parsed = parseObservationEnvelope(input);
  if (parsed.language !== "typescript") throw new Error("Expected a TypeScript observation envelope");

  // Preserve the existing empty-source failure report/exit code (ARCH-000).
  // This exception cannot return a successful report or inspect a policy node/edge.
  if (parsed.nodes.length === 0 && parsed.edges.length === 0 &&
      requiredTypeScriptAnalyses.every((id) => parsed.coverage[id] === "failed") &&
      parsed.diagnostics.length === 1 && parsed.diagnostics[0]?.code === "ARCH-000" &&
      order.length === 1 && order[0] === "diagnostic") {
    return evaluateArchitectureCore([{ kind: "diagnostic", diagnostic: parsed.diagnostics[0] }], new Map(), layerPolicy, collectDebt);
  }

  const envelope = requireObservationAnalyses(parsed, [...requiredTypeScriptAnalyses, ...(layerPolicy?.requiredAnalyses ?? [])]);
  const records: Observation[] = [];
  let units = 0, dependencies = 0, diagnostics = 0;
  for (const kind of order) {
    // Ordering is an in-process sidecar, not an independent graph or diagnostic source.
    // Each validated entry must be consumed exactly once.
    if (kind === "unit") {
      const unit = envelope.nodes[units++];
      if (!unit) throw new Error("Invalid observation order: excess unit");
      records.push({ kind, unit });
    } else if (kind === "dependency") {
      const edge = envelope.edges[dependencies++];
      if (!edge) throw new Error("Invalid observation order: excess dependency");
      records.push({ kind, edge });
    } else if (kind === "diagnostic") {
      const diagnostic = envelope.diagnostics[diagnostics++];
      if (!diagnostic) throw new Error("Invalid observation order: excess diagnostic");
      records.push({ kind, diagnostic });
    } else throw new Error("Invalid observation order: unknown kind");
  }
  if (units !== envelope.nodes.length || dependencies !== envelope.edges.length || diagnostics !== envelope.diagnostics.length)
    throw new Error("Invalid observation order: omitted entries");

  // Derive the graph from the same validated edge occurrences used for policy.
  // Keep inventory and traversal order so graph, cycle and baseline output stay stable.
  const graph = new Map<string, string[]>(envelope.nodes.map((node) => [node.path, []]));
  for (const edge of envelope.edges) {
    const targets = graph.get(edge.from.path);
    if (!targets) throw new Error("Missing validated dependency source");
    targets.push(edge.to.path);
  }
  return evaluateArchitectureCore(records, graph, layerPolicy, collectDebt);
}
