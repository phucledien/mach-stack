import { analysisIds, finding } from "./architecture-types.ts";
import type { AnalysisId, ArchitectureNode, LayerEvaluator, Digest } from "./architecture-types.ts";

function reject(message: string): never {
  throw new Error(`Invalid architecture policy: ${message}`);
}
function object(value: unknown, fields: readonly string[], label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) reject(`${label} must be an object`);
  for (const key of Object.keys(value).sort()) {
    if (!fields.includes(key)) reject(`${label} has unknown field ${JSON.stringify(key)}`);
  }
  return value as Record<string, unknown>;
}

function createSingleLayerEvaluator(input: unknown, digest: Digest): { evaluator: LayerEvaluator; needsPurity: boolean } {
  const config = object(input, ["version", "layers", "allow"], "policy");
  if (config.version !== 1) reject("expected version 1");
  if (!Array.isArray(config.layers) || config.layers.length === 0) reject("layers must be a non-empty array");
  if (!Array.isArray(config.allow)) reject("allow must be an array");

  const layers = new Map<string, boolean>();
  const roots = new Map<string, { root: string; layer: string }>();
  const layerInputs: unknown[] = config.layers;
  for (const [index, value] of layerInputs.entries()) {
    const label = `layers[${index}]`;
    const layer = object(value, ["name", "roots", "pure"], label);
    if (typeof layer.name !== "string" || !/^[a-z][a-z0-9-]*$/.test(layer.name))
      reject(`${label}.name must be a lowercase layer ID`);
    if (layers.has(layer.name)) reject(`duplicate layer ${layer.name}`);
    if (Object.hasOwn(layer, "pure") && typeof layer.pure !== "boolean") reject(`${label}.pure must be boolean`);
    if (!Array.isArray(layer.roots) || layer.roots.length === 0) reject(`${label}.roots must be a non-empty array`);
    layers.set(layer.name, layer.pure === true);
    for (const root of layer.roots as unknown[]) {
      if (typeof root !== "string" || !root.split("/").every((part) => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(part)))
        reject(`${label}.roots must contain relative directory paths without dot segments or globs`);
      const folded = root.toLowerCase();
      if (roots.has(folded)) reject(`duplicate or case-colliding directory ${root}`);
      roots.set(folded, { root, layer: layer.name });
    }
  }
  for (const [root, entry] of [...roots.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    const parts = root.split("/");
    for (let i = 1; i < parts.length; i++) {
      const ancestor = roots.get(parts.slice(0, i).join("/"));
      if (ancestor) reject(`overlapping directories ${ancestor.root} and ${entry.root}`);
    }
  }
  const allowed = new Map<string, Set<string>>([...layers.keys()].map((layer) => [layer, new Set<string>()]));
  const edgeInputs: unknown[] = config.allow;
  for (const [index, value] of edgeInputs.entries()) {
    const label = `allow[${index}]`;
    const edge = object(value, ["from", "to"], label);
    if (typeof edge.from !== "string" || typeof edge.to !== "string" || !layers.has(edge.from) || !layers.has(edge.to))
      reject(`${label} must name declared layers`);
    const targets = allowed.get(edge.from);
    if (!targets) reject(`${label} must name declared layers`);
    if (targets.has(edge.to)) reject(`duplicate allowed edge ${edge.from} -> ${edge.to}`);
    targets.add(edge.to);
  }
  const directoryLayers = new Map([...roots.values()].map(({ root, layer }) => [root, layer]));
  function classify({ kind, path: relative }: ArchitectureNode): string | undefined {
    if (kind !== "file" && kind !== "package") throw new Error(`Unsupported architecture node kind: ${kind}`);
    const parts = relative.split("/");
    const depth = kind === "file" ? parts.length - 1 : parts.length;
    for (let i = depth; i > 0; i--) {
      const layer = directoryLayers.get(parts.slice(0, i).join("/"));
      if (layer) return layer;
    }
    return undefined;
  }
  const evaluator: LayerEvaluator = {
    fingerprint() {
      const effective = {
        revision: "mach-declarative-layers-v1",
        roots: [...directoryLayers].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0),
        layers: [...layers.keys()].sort().map((layer) => [layer, layers.get(layer), [...(allowed.get(layer) ?? [])].sort()]),
      };
      return digest(effective);
    },
    isPure(node) {
      const layer = classify(node);
      return layer !== undefined && layers.get(layer) === true;
    },
    inspectNode(node) {
      return !classify(node) ? finding("ARCH-007", `${node.path}: no configured layer`, node.path) : undefined;
    },
    inspectEdge({ from, to, location }) {
      const a = classify(from), b = classify(to);
      if (a && b && !allowed.get(a)?.has(b)) {
        return finding("ARCH-001", `${from.path} -> ${to.path}: forbidden dependency (${a} -> ${b})`,
          location?.file ?? from.path, location);
      }
      return undefined;
    },
  };
  return { evaluator, needsPurity: [...layers.values()].some((pure) => pure) };
}

type PolicyMember = Readonly<{ id: string; evaluator: LayerEvaluator; required: readonly AnalysisId[] }>;
const compare = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;

function member(input: unknown, digest: Digest, base: boolean): PolicyMember {
  const label = base ? "base" : "extension";
  const value = object(input, base ? ["policy", "requiredAnalyses"] : ["id", "policy", "requiredAnalyses"], label);
  const id = base ? "base" : value.id;
  if (typeof id !== "string" || id.length > 64 || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?![\s\S])/.test(id) || (!base && id === "base"))
    reject("invalid or reserved extension ID");
  if (!Object.hasOwn(value, "policy") || !Object.hasOwn(value, "requiredAnalyses") || (!base && !Object.hasOwn(value, "id")))
    reject(label + " missing required field");
  if (!Array.isArray(value.requiredAnalyses)) reject(label + ".requiredAnalyses must be an array");
  const required = new Set<AnalysisId>();
  for (const item of value.requiredAnalyses as unknown[]) {
    const analysis = analysisIds.find((candidate) => candidate === item);
    if (!analysis || required.has(analysis)) reject(label + " has unknown or duplicate required analysis");
    required.add(analysis);
  }
  // Each member is a complete v1 policy, not a patch or executable rule.
  const { evaluator, needsPurity } = createSingleLayerEvaluator(value.policy, digest);
  required.add("dependency-graph");
  if (needsPurity) required.add("typescript-purity-heuristics");
  return { id, evaluator, required: [...required].sort(compare) };
}

function compose(input: unknown, digest: Digest): LayerEvaluator {
  const config = object(input, ["version", "base", "extensions"], "composition");
  if (config.version !== 2 || !Object.hasOwn(config, "base") || !Object.hasOwn(config, "extensions") ||
      !Array.isArray(config.extensions)) reject("expected version 2 with base and extensions");
  const base = member(config.base, digest, true);
  const extensions = (config.extensions as unknown[]).map((entry) => member(entry, digest, false));
  const ids = new Set<string>();
  for (const extension of extensions) {
    if (ids.has(extension.id)) reject("duplicate extension ID " + extension.id);
    ids.add(extension.id);
  }
  const members = [base, ...extensions.sort((a, b) => compare(a.id, b.id))];
  const requiredAnalyses = Object.freeze([...new Set(members.flatMap((entry) => entry.required))].sort(compare));
  // Distinct domain/version and membership identity bind reviewed baselines to the
  // full effective composition. Existing v1 fingerprints are not changed.
  const fingerprint = digest({
    revision: "mach-composed-layers-v2",
    members: members.map(({ id, evaluator, required }) => [id, evaluator.fingerprint(), required]),
    requiredAnalyses,
  });
  return Object.freeze({
    requiredAnalyses,
    fingerprint: () => fingerprint,
    isPure: (node: ArchitectureNode) => members.some(({ evaluator }) => evaluator.isPure(node)),
    inspectNode(node: ArchitectureNode) {
      for (const { evaluator } of members) {
        const diagnostic = evaluator.inspectNode(node);
        if (diagnostic) return diagnostic;
      }
      return undefined;
    },
    inspectEdge(edge: Parameters<LayerEvaluator["inspectEdge"]>[0]) {
      // Classification is conjunctive too. This also makes the standalone edge
      // API fail closed when an endpoint is outside any member's layer inventory.
      for (const { evaluator } of members) {
        const diagnostic = evaluator.inspectNode(edge.from) ?? evaluator.inspectNode(edge.to);
        if (diagnostic) return diagnostic;
      }
      // An unclassified endpoint takes precedence over any baselinable denial.
      for (const { evaluator } of members) {
        const diagnostic = evaluator.inspectEdge(edge);
        if (diagnostic) return diagnostic;
      }
      return undefined;
    },
  });
}

/** V1 remains the legacy standalone policy; V2 composes full policies conjunctively. */
export function createLayerEvaluator(input: unknown, digest: Digest): LayerEvaluator {
  if (input !== null && typeof input === "object" && !Array.isArray(input) &&
      "version" in input && input.version === 2 &&
      !("layers" in input) && !("allow" in input)) return compose(input, digest);
  return createSingleLayerEvaluator(input, digest).evaluator;
}
