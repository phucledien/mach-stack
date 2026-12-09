import { finding } from "./architecture-types.ts";
import type { ArchitectureNode, DependencyEdge, Digest, LayerEvaluator } from "./architecture-types.ts";

type Role = "core" | "native" | "composition" | "entry";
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
  if (!exact(input, ["version", "files", "crossImports"]) || input.version !== 1 ||
      !record(input.files) || !Array.isArray(input.crossImports)) invalid("expected version 1, files and crossImports");
  const rules = new Map<string, Rule>();
  for (const [file, rule] of Object.entries(input.files)) {
    if (!pathPattern.test(file) || !exact(rule, ["role", "external"]) ||
        !roles.some((role) => role === rule.role) || !Array.isArray(rule.external)) invalid(`invalid rule for ${file}`);
    const role = rule.role as Role;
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
  if (!rules.size) invalid("empty file inventory");
  const cross = new Set<string>();
  for (const edge of input.crossImports as unknown[]) {
    if (!exact(edge, ["from", "to"]) || typeof edge.from !== "string" || typeof edge.to !== "string") invalid("malformed cross import");
    const from = rules.get(edge.from), to = rules.get(edge.to);
    if (!from || !to || group(edge.from) === group(edge.to) || !allowed[from.role].includes(to.role)) invalid("invalid cross import");
    const entry = key(edge.from, edge.to);
    if (cross.has(entry)) invalid("duplicate cross import");
    cross.add(entry);
  }
  const files = [...rules.keys()].sort();
  return {
    files,
    fingerprint: () => digest(input),
    isPure: (node) => rules.get(node.path)?.role === "core",
    permitsExternal: (node, specifier) => rules.get(node.path)?.external.includes(specifier) ?? false,
    inspectNode(node) {
      if (!rules.has(node.path)) return finding("ARCH-007", `${node.path}: unclassified tooling file`, node.path);
      return undefined;
    },
    inspectEdge(edge: DependencyEdge) {
      const from = rules.get(edge.from.path), to = rules.get(edge.to.path);
      if (!from || !to || !allowed[from.role].includes(to.role) ||
          (group(edge.from.path) !== group(edge.to.path) && !cross.has(key(edge.from.path, edge.to.path))))
        return finding("ARCH-001", `${edge.from.path} -> ${edge.to.path}: forbidden tooling dependency`, edge.from.path, edge.location);
      return undefined;
    },
  };
}
