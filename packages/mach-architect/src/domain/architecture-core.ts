import { finding } from "./architecture-types.ts";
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

export function evaluateArchitecture(records: readonly Observation[], graph: ReadonlyMap<string, readonly string[]>,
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
      if (diagnostic && collectDebt) debt.push({ from: from.path, to: to.path, specifier, index: diagnostics.length });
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
