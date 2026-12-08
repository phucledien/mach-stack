import { compare, ManifestError, parseManifest, parseRef, refKey } from "./manifest.ts";
import type { Manifest } from "./manifest.ts";

/** Pure dependency resolution; no filesystem, network, or executable templates. */
export function resolvePresets(catalog: readonly unknown[], roots: readonly unknown[]): readonly Manifest[] {
  const index = new Map<string, Manifest>();
  const selected = new Map<string, Manifest>();
  const visiting = new Set<string>();
  const done = new Set<string>();
  const ordered: Manifest[] = [];

  for (const manifest of catalog.map(parseManifest).sort((a, b) => compare(refKey(a), refKey(b)))) {
    const key = refKey(manifest);
    if (index.has(key)) throw new ManifestError("DUPLICATE_MANIFEST", key);
    index.set(key, manifest);
  }

  function visit(key: string): void {
    if (visiting.has(key)) throw new ManifestError("DEPENDENCY_CYCLE", [...visiting, key].join(" -> "));
    if (done.has(key)) return;
    const manifest = index.get(key);
    if (!manifest) throw new ManifestError("MISSING_DEPENDENCY", key);
    const previous = selected.get(manifest.id);
    if (previous && previous.version !== manifest.version) {
      throw new ManifestError("VERSION_CONFLICT", `${refKey(previous)} vs ${key}`);
    }
    selected.set(manifest.id, manifest);
    visiting.add(key);
    for (const dependency of manifest.dependencies) visit(refKey(dependency));
    visiting.delete(key);
    done.add(key);
    ordered.push(manifest);
  }

  for (const key of roots.map(parseRef).map(refKey).sort(compare)) visit(key);
  for (const manifest of [...selected.values()].sort((a, b) => compare(a.id, b.id))) {
    for (const conflict of manifest.conflicts) {
      if (selected.has(conflict)) throw new ManifestError("PRESET_CONFLICT", `${manifest.id} vs ${conflict}`);
    }
  }
  return Object.freeze(ordered);
}
