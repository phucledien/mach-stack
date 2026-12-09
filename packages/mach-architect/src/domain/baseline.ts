import type { ArchitectureReport, DebtReport, Diagnostic } from "./architecture-types.ts";

type DebtKey = { from: string; to: string; specifier: string };
type BaselineEntry = DebtKey & { count: number };
type Baseline = { version: 1; policyFingerprint: string; entries: BaselineEntry[] };
const keyOf = ({ from, to, specifier }: DebtKey): string =>
  JSON.stringify([from, to, specifier]);
const pathPattern = (file: unknown): file is string =>
  typeof file === "string" &&
  file.endsWith(".ts") &&
  !file.includes("\\") &&
  !file.includes("\0") &&
  file.split("/").every((part) => part && part !== "." && part !== "..");

export function previewBaseline({ debt, policyFingerprint }: DebtReport): Baseline {
  const byKey = new Map<string, BaselineEntry>();
  for (const { from, to, specifier } of debt) {
    const key = keyOf({ from, to, specifier });
    const entry = byKey.get(key);
    if (entry) entry.count++;
    else byKey.set(key, { from, to, specifier, count: 1 });
  }
  return {
    version: 1,
    policyFingerprint,
    entries: [...byKey.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, entry]) => entry),
  };
}


function parseBaseline(config: unknown, fingerprint: string): Map<string, BaselineEntry> {
  const invalid = (reason: string) => new Error(`Invalid architecture baseline: ${reason}`);
  const keys = (obj: unknown, expected: readonly string[]): obj is Record<string, unknown> =>
    obj !== null &&
    typeof obj === "object" &&
    !Array.isArray(obj) &&
    Object.keys(obj).length === expected.length &&
    expected.every((key) => Object.hasOwn(obj, key));
  if (
    !keys(config, ["version", "policyFingerprint", "entries"]) ||
    config.version !== 1 ||
    !Array.isArray(config.entries)
  ) {
    throw invalid("expected version 1, policyFingerprint and entries");
  }
  if (config.policyFingerprint !== fingerprint)
    throw invalid("policy fingerprint differs; regenerate and review");
  const entries = new Map<string, BaselineEntry>();
  const candidates: unknown[] = config.entries;
  for (const [i, entry] of candidates.entries()) {
    if (
      !keys(entry, ["from", "to", "specifier", "count"]) ||
      !pathPattern(entry.from) ||
      !pathPattern(entry.to) ||
      typeof entry.specifier !== "string" ||
      !entry.specifier ||
      typeof entry.count !== "number" || !Number.isSafeInteger(entry.count) ||
      entry.count < 1
    ) {
      throw invalid(`malformed entries[${i}]`);
    }
    const normalized = { from: entry.from, to: entry.to, specifier: entry.specifier, count: entry.count };
    const key = keyOf(normalized);
    if (entries.has(key)) throw invalid(`duplicate entries[${i}]`);
    entries.set(key, normalized);
  }
  return entries;
}


export function applyBaselineCore(
  { files, edges, diagnostics, debt, policyFingerprint }: DebtReport,
  config: unknown,
): ArchitectureReport & { baselined: Diagnostic[] } {
  const expected = parseBaseline(config, policyFingerprint);
  const remaining = new Map(
    [...expected].map(([key, entry]) => [key, entry.count]),
  );
  const suppressed = new Set<number>();
  // Consume one reviewed occurrence at a time. Do not match on text or line.
  for (const occurrence of debt) {
    const key = keyOf(occurrence);
    const count = remaining.get(key) ?? 0;
    if (count > 0) {
      suppressed.add(occurrence.index);
      remaining.set(key, count - 1);
    }
  }

  const active = diagnostics.filter((_, i) => !suppressed.has(i));
  for (const key of [...remaining.keys()].sort()) {
    const count = remaining.get(key);
    if (!count) continue;
    const entry = expected.get(key);
    if (!entry) throw new Error("Missing reviewed baseline entry");
    const { from, to, specifier } = entry;
    active.push({
      code: "ARCH-008",
      message: `Stale baseline: ${JSON.stringify(from)} -> ${JSON.stringify(to)} via ${JSON.stringify(specifier)} (remove ${count} reviewed occurrence(s))`,
      file: from,
      line: null,
      column: null,
    });
  }
  return {
    files,
    edges,
    errors: [...new Set(active.map(({ message }) => message))],
    diagnostics: active,
    baselined: diagnostics.filter((_, i) => suppressed.has(i)),
  };
}
