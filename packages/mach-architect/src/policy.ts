import { finding } from "./architecture-types.ts";
import type { ArchitectureNode, LayerEvaluator, Digest } from "./architecture-types.ts";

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

export function createLayerEvaluator(input: unknown, digest: Digest): LayerEvaluator {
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
  return {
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
}
