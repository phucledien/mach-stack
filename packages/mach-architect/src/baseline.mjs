import { readFileSync } from "node:fs";

const keyOf = ({ from, to, specifier }) =>
  JSON.stringify([from, to, specifier]);
const pathPattern = (file) =>
  typeof file === "string" &&
  file.endsWith(".ts") &&
  !file.includes("\\") &&
  !file.includes("\0") &&
  file.split("/").every((part) => part && part !== "." && part !== "..");

export function previewBaseline({ debt, policyFingerprint }) {
  const byKey = new Map();
  for (const { from, to, specifier } of debt) {
    const key = keyOf({ from, to, specifier });
    const entry = byKey.get(key);
    if (entry) entry.count++;
    else byKey.set(key, { from, to, specifier, count: 1 });
  }
  return {
    version: 1,
    policyFingerprint,
    entries: [...byKey.keys()].sort().map((key) => byKey.get(key)),
  };
}

function readBaseline(file, fingerprint) {
  const invalid = (reason) =>
    new Error(`Invalid architecture baseline: ${reason}`);
  let config;
  try {
    config = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw invalid(error.message);
  }
  const keys = (obj, expected) =>
    obj &&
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
  const entries = new Map();
  for (const [i, entry] of config.entries.entries()) {
    if (
      !keys(entry, ["from", "to", "specifier", "count"]) ||
      !pathPattern(entry.from) ||
      !pathPattern(entry.to) ||
      typeof entry.specifier !== "string" ||
      !entry.specifier ||
      !Number.isSafeInteger(entry.count) ||
      entry.count < 1
    ) {
      throw invalid(`malformed entries[${i}]`);
    }
    const key = keyOf(entry);
    if (entries.has(key)) throw invalid(`duplicate entries[${i}]`);
    entries.set(key, entry);
  }
  return entries;
}

export function applyBaseline(
  { files, edges, diagnostics, debt, policyFingerprint },
  file,
) {
  const expected = readBaseline(file, policyFingerprint);
  const remaining = new Map(
    [...expected].map(([key, entry]) => [key, entry.count]),
  );
  const suppressed = new Set();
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
    if (count === 0) continue;
    const { from, to, specifier } = expected.get(key);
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
