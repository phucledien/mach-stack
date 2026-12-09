import schema from "../../schema/manifest-v1.json" with { type: "json" };
import { Ajv } from "ajv";
import type { Manifest, PresetRef } from "./manifest.ts";

export type Artifact = Readonly<{ source: "repository" | "ecommerce" | "architect"; path: string }>;
export type PresetCheck = "architecture" | "lint" | "typecheck:tsc" | "test" | "test:node";
export type Toolchain = Readonly<{ bun: string; nodeMajor: number }>;
export type PresetContribution = Readonly<{
  compatibility: Readonly<{ bun: string; nodeMin: number }>;
  artifacts: readonly Artifact[];
  checks: readonly PresetCheck[];
}>;
export type ComposedPreset = { presets: PresetRef[]; artifacts: Artifact[]; checks: PresetCheck[] };
import { compare, ManifestError, refKey } from "./manifest.ts";
import { resolvePresets } from "./resolve.ts";

const validate = new Ajv({strict: true}).compile<Manifest & PresetContribution>(schema);
function fail(code: string, detail: string): never { throw new ManifestError(code, detail); }
const order: readonly PresetCheck[] = ["architecture", "lint", "typecheck:tsc", "test", "test:node"];

export function composePresets(manifests: readonly unknown[], roots: readonly unknown[], toolchain: Toolchain): ComposedPreset {
  if (!Array.isArray(manifests) || manifests.length > 64 || !Array.isArray(roots) || roots.length > 64) {
    fail("CATALOG_LIMIT", "expected no more than 64 manifests or roots");
  }
  const contributions = new Map<string, PresetContribution>();
  const catalog: readonly unknown[] = manifests;
  const cores = catalog.map((entry) => {
    if (!validate(entry)) fail("MANIFEST_INVALID", "does not conform to manifest-v1 schema");
    const {compatibility, artifacts, checks, ...core} = entry;
    contributions.set(refKey(core), {compatibility, artifacts, checks});
    return core;
  });
  const resolved = resolvePresets(cores, roots);
  for (const kind of ["base", "application"]) {
    if (resolved.filter((entry) => entry.kind === kind).length !== 1) {
      fail("MANIFEST_COMPOSITION", `expected exactly one ${kind} preset`);
    }
  }

  const claimed = new Set<string>(), checks = new Set<PresetCheck>(), entries: Artifact[] = [];
  for (const ref of resolved) {
    const contribution = contributions.get(refKey(ref));
    if (!contribution) fail("MISSING_DEPENDENCY", refKey(ref));
    const {compatibility, artifacts, checks: required} = contribution;
    if (toolchain.bun !== compatibility.bun || toolchain.nodeMajor < compatibility.nodeMin) {
      fail("TOOLCHAIN_MISMATCH", refKey(ref));
    }
    for (const artifact of [...artifacts].sort((a, b) => compare(a.path, b.path))) {
      const key = artifact.path.toLowerCase();
      if (claimed.has(key)) fail("ARTIFACT_CONFLICT", artifact.path);
      claimed.add(key);
      entries.push({...artifact});
    }
    for (const check of required) checks.add(check);
  }
  if (entries.length > 512) fail("CATALOG_LIMIT", "more than 512 resolved artifacts");
  return {
    presets: resolved.map(({id, version}) => ({id, version})),
    artifacts: entries.sort((a, b) => compare(a.path, b.path)),
    checks: order.filter((check) => checks.has(check)),
  };
}
