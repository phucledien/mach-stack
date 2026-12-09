export type PresetKind = "base" | "application" | "capability" | "verification";
export type PresetRef = Readonly<{ id: string; version: string }>;
export type Manifest = Readonly<{
  schemaVersion: 1;
  id: string;
  version: string;
  kind: PresetKind;
  dependencies: readonly PresetRef[];
  conflicts: readonly string[];
}>;

const idPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const versionPattern = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;
const kinds: readonly string[] = ["base", "application", "capability", "verification"];

export class ManifestError extends Error {
  readonly code: string;

  constructor(code: string, detail: string) {
    super(`${code}: ${detail}`);
    this.name = "ManifestError";
    this.code = code;
  }
}

function fail(detail: string): never {
  throw new ManifestError("MANIFEST_INVALID", detail);
}

function object(value: unknown, keys: readonly string[], label: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) fail(label);
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length !== keys.length || keys.some((key) => !Object.hasOwn(record, key))) {
    fail(`${label}: unexpected or missing fields`);
  }
  return record;
}

function matching(value: unknown, pattern: RegExp, label: string): string {
  if (typeof value !== "string" || !pattern.test(value) || value.trim() !== value) fail(label);
  return value;
}

export function parseRef(value: unknown): PresetRef {
  const ref = object(value, ["id", "version"], "reference");
  return Object.freeze({ id: matching(ref.id, idPattern, "id"), version: matching(ref.version, versionPattern, "version") });
}

export function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function refKey(ref: PresetRef): string {
  return `${ref.id}@${ref.version}`;
}

export function parseManifest(value: unknown): Manifest {
  const record = object(value, ["schemaVersion", "id", "version", "kind", "dependencies", "conflicts"], "manifest");
  if (record.schemaVersion !== 1) fail("schemaVersion");
  const { id, version } = parseRef({ id: record.id, version: record.version });
  if (typeof record.kind !== "string" || !kinds.includes(record.kind)) fail("kind");
  if (!Array.isArray(record.dependencies) || !Array.isArray(record.conflicts)) fail("dependencies/conflicts must be arrays");
  const dependencies = Array.from(record.dependencies, parseRef).sort((a, b) => compare(refKey(a), refKey(b)));
  const conflicts = Array.from(record.conflicts, (entry: unknown) => matching(entry, idPattern, "conflict id")).sort(compare);
  if (new Set(dependencies.map((entry) => entry.id)).size !== dependencies.length) fail("duplicate dependency id");
  if (new Set(conflicts).size !== conflicts.length || conflicts.includes(id)) fail("duplicate or self conflict");
  return Object.freeze({ schemaVersion: 1, id, version, kind: record.kind as PresetKind, dependencies: Object.freeze(dependencies), conflicts: Object.freeze(conflicts) });
}
