import type { ArchitectureNode, DependencyEdge, LayerEvaluator, Diagnostic } from "../../../packages/mach-architect/src/architecture-types.ts";

type GoIO = Readonly<{ realpath: (path: string) => string; localChild: (root: string, dir: string) => string }>;
const compare = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function observeGoOutput(root: string, output: string, io: GoIO): { nodes: ArchitectureNode[]; observations: DependencyEdge[] } {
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
  return { nodes: [...nodes.values()].sort((a, b) => compare(a.path, b.path)), observations };
}

export function evaluateGoGraph(rules: LayerEvaluator, nodes: ArchitectureNode[], observations: DependencyEdge[]): { language: "go"; packages: string[]; diagnostics: Diagnostic[] } {
  const diagnostics = [...nodes.map((node) => rules.inspectNode(node)), ...observations.map((edge) => rules.inspectEdge(edge))]
    .filter((diagnostic): diagnostic is Diagnostic => diagnostic !== undefined);
  return { language: "go", packages: nodes.map((node) => node.path), diagnostics };
}
