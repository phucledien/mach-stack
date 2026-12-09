import { requireObservationAnalyses, type ArchitectureNode, type DependencyEdge, type LayerEvaluator, type Diagnostic, type ObservationEnvelopeV1 } from "@mach-stack/architect/core";

type GoIO = Readonly<{ realpath: (path: string) => string; localChild: (root: string, dir: string) => string }>;
const compare = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function observeGoOutput(root: string, output: string, io: GoIO): { nodes: ArchitectureNode[]; observations: DependencyEdge[]; envelope: ObservationEnvelopeV1 } {
  let packages: unknown[];
  try {
    const trimmed = output.trim();
    packages = trimmed ? trimmed.split(/\r?\n(?=\{)/).map((record): unknown => JSON.parse(record)) : [];
  } catch (error) {
    throw new Error("Invalid Go package discovery output", { cause: error });
  }
  if (!packages.length) throw new Error("No Go packages found in the selected module");
  const nodes = new Map<string, ArchitectureNode>(), imports = new Map<string, string[]>();
  let modulePath: string | undefined;
  for (const pkg of packages) {
    if (!object(pkg) || !object(pkg.Module) || !pkg.Module.Main ||
      typeof pkg.Module.Path !== "string" || !pkg.Module.Path || typeof pkg.Module.Dir !== "string" ||
      io.realpath(pkg.Module.Dir) !== root || typeof pkg.ImportPath !== "string" ||
      typeof pkg.Dir !== "string" || pkg.Error || pkg.Incomplete)
      throw new Error("Invalid package or package not in the selected Go module");
    modulePath ??= pkg.Module.Path;
    if (modulePath !== pkg.Module.Path ||
      (pkg.ImportPath !== modulePath && !pkg.ImportPath.startsWith(modulePath + "/")) ||
      nodes.has(pkg.ImportPath) ||
      (pkg.Imports !== undefined && (!Array.isArray(pkg.Imports) || pkg.Imports.some((id: unknown) => typeof id !== "string"))))
      throw new Error("Inconsistent Go package discovery output");
    nodes.set(pkg.ImportPath, { kind: "package", path: io.localChild(root, pkg.Dir) });
    imports.set(pkg.ImportPath, (pkg.Imports ?? []) as string[]);
  }
  const observations: DependencyEdge[] = [];
  for (const [from, owner] of [...nodes.entries()].sort(([a], [b]) => compare(a, b))) {
    for (const to of [...new Set(imports.get(from) ?? [])].sort(compare)) {
      const target = nodes.get(to);
      if (target) observations.push({ from: owner, to: target, specifier: to });
      else if (modulePath && (to === modulePath || to.startsWith(modulePath + "/")))
        throw new Error(`Go package not in discovered inventory: ${to}`);
    }
  }
  const orderedNodes = [...nodes.values()].sort((a, b) => compare(a.path, b.path));
  return { nodes: orderedNodes, observations, envelope: goEnvelope(orderedNodes, observations) };
}

function goEnvelope(nodes: readonly ArchitectureNode[], edges: readonly DependencyEdge[]): ObservationEnvelopeV1 {
  return {
    schemaVersion: 1,
    language: "go",
    adapter: { id: "local-package-graph", version: "0.1.0" },
    scope: "active-go-packages",
    supportedAnalyses: ["dependency-graph"],
    coverage: {
      "dependency-graph": "complete",
      "typescript-import-checks": "unsupported",
      "typescript-purity-heuristics": "unsupported",
      "all-test-sources": "unsupported",
      "all-build-variants": "unsupported",
    },
    nodes, edges, diagnostics: [],
  };
}

/** Only the active local Go package graph is required by the existing Go proof. */
export function evaluateGoObservation(rules: LayerEvaluator, input: unknown): { language: "go"; packages: string[]; diagnostics: Diagnostic[] } {
  const envelope = requireObservationAnalyses(input, ["dependency-graph", ...(rules.requiredAnalyses ?? [])]);
  if (envelope.language !== "go") throw new Error("Expected a Go observation envelope");
  const diagnostics = [...envelope.diagnostics, ...envelope.nodes.map((node) => rules.inspectNode(node)),
    ...envelope.edges.map((edge) => rules.inspectEdge(edge))]
    .filter((diagnostic): diagnostic is Diagnostic => diagnostic !== undefined);
  return { language: "go", packages: envelope.nodes.map((node) => node.path), diagnostics };
}

// Retain the existing pure helper while routing it through the same validation.
export function evaluateGoGraph(rules: LayerEvaluator, nodes: ArchitectureNode[], observations: DependencyEdge[]): { language: "go"; packages: string[]; diagnostics: Diagnostic[] } {
  return evaluateGoObservation(rules, goEnvelope(nodes, observations));
}
