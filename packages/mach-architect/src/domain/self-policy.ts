import { finding } from "./architecture-types.ts";
import type { ArchitectureNode, DependencyEdge, Digest, LayerEvaluator } from "./architecture-types.ts";

type Role = "core" | "native" | "composition" | "entry";
type Zone = "domain" | "ports" | "operations" | "adapters" | "api" | "wiring" | "cli";
const zoneRoles: Readonly<Record<Zone, Role>> = { domain: "core", ports: "core", operations: "core", adapters: "native", api: "core", wiring: "composition", cli: "entry" };
const zoneEdges: Readonly<Record<Zone, readonly Zone[]>> = {
  domain: ["domain"], ports: ["domain", "ports"], operations: ["domain", "ports", "operations"],
  adapters: ["domain", "ports", "operations", "adapters"], api: ["domain", "ports"],
  wiring: ["domain", "ports", "operations", "adapters", "api"], cli: ["api", "wiring"],
};
function zone(file: string): Zone | undefined {
  const parts = file.split("/");
  if (parts[0] !== "packages" || parts[2] !== "src") return undefined;
  if (parts.length === 4) return parts[3] === "index.ts" ? "api" : parts[3] === "wiring.ts" ? "wiring" : parts[3] === "cli.ts" ? "cli" : undefined;
  if (parts.length === 5 && parts[3] === "entrypoints") return "cli";
  const layer = parts[3];
  return layer === "domain" || layer === "ports" || layer === "operations" || layer === "adapters" ? layer : undefined;
}
type Rule = Readonly<{ role: Role; external: readonly string[] }>;
const roles: readonly Role[] = ["core", "native", "composition", "entry"];
const allowed: Readonly<Record<Role, readonly Role[]>> = {
  core: ["core"],
  native: ["core", "native"],
  composition: ["core", "native", "composition"],
  entry: ["core", "native", "composition"],
};
const group = (file: string): string => file.split("/").slice(0, 2).join("/");
const pathPattern = /^(?:packages\/[a-z0-9-]+\/src|languages\/[a-z0-9-]+\/adapter)(?:\/[a-zA-Z0-9_-]+)*\/[a-zA-Z0-9_-]+\.ts$/;
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function exact(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return record(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
function invalid(message: string): never {
  throw new Error(`Invalid self-architecture policy: ${message}`);
}
const key = (from: string, to: string): string => JSON.stringify([from, to]);

export function createSelfPolicy(input: unknown, digest: Digest): LayerEvaluator & {
  files: readonly string[];
  permitsExternal: (owner: ArchitectureNode, specifier: string) => boolean;
} {
  if ((!exact(input, ["version", "files", "crossImports"]) && !exact(input, ["version", "files", "crossImports", "structured"])) || input.version !== 1 ||
      !record(input.files) || !Array.isArray(input.crossImports)) invalid("expected version 1, files and crossImports");
  const structured = new Set<string>();
  if ("structured" in input) {
    if (!Array.isArray(input.structured)) invalid("structured must be an array");
    for (const value of input.structured as unknown[]) {
      if (typeof value !== "string" || !/^packages\/[a-z0-9-]+$/.test(value) || structured.has(value)) invalid("invalid structured package");
      structured.add(value);
    }
  }
  const rules = new Map<string, Rule>();
  for (const [file, rule] of Object.entries(input.files)) {
    if (!pathPattern.test(file) || !exact(rule, ["role", "external"]) ||
        !roles.some((role) => role === rule.role) || !Array.isArray(rule.external)) invalid(`invalid rule for ${file}`);
    const role = rule.role as Role;
    if (structured.has(group(file))) {
      const kind = zone(file);
      if (!kind || zoneRoles[kind] !== role) invalid(`role conflicts with structured zone: ${file}`);
    }
    const external: string[] = [];
    for (const spec of rule.external as unknown[]) {
      if (typeof spec !== "string" || !spec || external.includes(spec)) invalid(`invalid external import for ${file}`);
      // Core may use reviewed JSON and pure schema-validation library, not native APIs.
      if (role === "core" && spec !== "ajv" && !/^\.{1,2}\/[A-Za-z0-9_./-]+\.json$/.test(spec))
        invalid(`core external import ${spec} in ${file}`);
      external.push(spec);
    }
    rules.set(file, { role, external });
  }
  if (!rules.size && !structured.size) invalid("empty file inventory");
  function classify(file: string): Rule | undefined {
    if (!pathPattern.test(file)) return undefined;
    const explicit = rules.get(file);
    if (explicit) return explicit;
    const kind = structured.has(group(file)) ? zone(file) : undefined;
    return kind ? { role: zoneRoles[kind], external: [] } : undefined;
  }
  function permitsEdge(fromFile: string, toFile: string): boolean {
    const from = classify(fromFile), to = classify(toFile);
    if (!from || !to || !allowed[from.role].includes(to.role)) return false;
    const fromGroup = group(fromFile), toGroup = group(toFile);
    if (fromGroup === toGroup && structured.has(fromGroup)) {
      const a = zone(fromFile), b = zone(toFile);
      return a !== undefined && b !== undefined && zoneEdges[a].includes(b);
    }
    if (fromGroup !== toGroup && structured.has(toGroup) && zone(toFile) !== "api") return false;
    return true;
  }
  const required = new Set(rules.keys());
  const cross = new Set<string>();
  for (const edge of input.crossImports as unknown[]) {
    if (!exact(edge, ["from", "to"]) || typeof edge.from !== "string" || typeof edge.to !== "string") invalid("malformed cross import");
    if (group(edge.from) === group(edge.to) || !permitsEdge(edge.from, edge.to)) invalid("invalid cross import");
    required.add(edge.from);
    required.add(edge.to);
    const entry = key(edge.from, edge.to);
    if (cross.has(entry)) invalid("duplicate cross import");
    cross.add(entry);
  }
  const files = [...required].sort();
  return {
    files,
    fingerprint: () => digest(input),
    isPure: (node) => classify(node.path)?.role === "core",
    permitsExternal: (node, specifier) => classify(node.path)?.external.includes(specifier) ?? false,
    inspectNode(node) {
      if (!classify(node.path)) return finding("ARCH-007", `${node.path}: unclassified tooling file`, node.path);
      return undefined;
    },
    inspectEdge(edge: DependencyEdge) {
      if (!permitsEdge(edge.from.path, edge.to.path) ||
          (group(edge.from.path) !== group(edge.to.path) && !cross.has(key(edge.from.path, edge.to.path))))
        return finding("ARCH-001", `${edge.from.path} -> ${edge.to.path}: forbidden tooling dependency`, edge.from.path, edge.location);
      return undefined;
    },
  };
}
