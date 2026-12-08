import { readFileSync } from "node:fs";
import Ajv from "ajv";
import { compare, ManifestError, refKey } from "./manifest.ts";
import { resolvePresets } from "./resolve.ts";

const schema = JSON.parse(readFileSync(new URL("../schema/manifest-v1.json", import.meta.url), "utf8"));
const validate = new Ajv({strict: true}).compile(schema);
const fail = (code, detail) => { throw new ManifestError(code, detail); };
const order = ["architecture", "lint", "typecheck:tsc", "test", "test:node"];

export function composePresets(manifests, roots, toolchain) {
  if (!Array.isArray(manifests) || manifests.length > 64 || !Array.isArray(roots) || roots.length > 64) {
    fail("CATALOG_LIMIT", "expected no more than 64 manifests or roots");
  }
  const contributions = new Map();
  const cores = manifests.map((entry) => {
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

  const claimed = new Set(), checks = new Set(), entries = [];
  for (const ref of resolved) {
    const {compatibility, artifacts, checks: required} = contributions.get(refKey(ref));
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
