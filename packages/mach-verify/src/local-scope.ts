import { normalizeManifest } from "./gate-manifest.ts";
import type { GateManifest } from "./gate-manifest.ts";

type ScopeRule = { path: string; prefix: boolean; gates: string[] };
type FallbackReason = "uncertain-change-set" | "no-changes" | "unmapped-path";
type ScopeBase = { kind: "local-only"; base: string; changedFileCount: number | null };
export type ScopePlan = { manifest: GateManifest; scope: ScopeBase &
  ({ selection: "full"; reason: FallbackReason } | { selection: "mapped"; reason: "mapped-paths" }) };
export type ScopeIO = Readonly<{
  realpath: (path: string) => string;
  git: (root: string, ...args: string[]) => string;
  isFile: (path: string) => boolean;
  join: (...paths: string[]) => string;
}>;

const FULL_COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})(?![\s\S])/;
const MAX_CHANGED = 2048;
const MAX_RULES = 64;

function fields(value: unknown, names: readonly string[]): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === names.length &&
    names.every((name) => Object.hasOwn(value, name))
  );
}

function portable(file: unknown): file is string {
  return (
    typeof file === "string" &&
    file.length <= 240 &&
    file
      .split("/")
      .every(
        (part) =>
          /^[A-Za-z0-9_-]/.test(part) &&
          !/[^A-Za-z0-9_.-]/.test(part) &&
          !part.endsWith("."),
      )
  );
}

function policyRules(config: unknown, manifest: GateManifest): ScopeRule[] {
  if (
    !fields(config, ["version", "rules"]) ||
    config.version !== 1 ||
    !Array.isArray(config.rules) ||
    config.rules.length < 1 ||
    config.rules.length > MAX_RULES
  ) {
    throw new Error("Expected local scope version 1 and 1–64 rules");
  }
  const known = new Set(manifest.gates.map(({ id }) => id));
  const seen = new Set<string>();
  const rules: unknown[] = config.rules;
  return rules.map((rule) => {
    if (!fields(rule, ["path", "gates"]) || typeof rule.path !== "string") {
      throw new Error("Expected local scope rule with path and gates");
    }
    const prefix = rule.path.endsWith("/");
    const file = prefix ? rule.path.slice(0, -1) : rule.path;
    const key = rule.path.toLowerCase();
    if (
      !portable(file) ||
      seen.has(key) ||
      !Array.isArray(rule.gates) ||
      !rule.gates.length ||
      rule.gates.length > known.size ||
      new Set(rule.gates).size !== rule.gates.length ||
      rule.gates.some((id: unknown) => typeof id !== "string" || !known.has(id))
    ) {
      throw new Error(
        "Invalid local scope path, duplicate rule or gate selection",
      );
    }
    seen.add(key);
    return { path: rule.path, prefix, gates: [...rule.gates] as string[] };
  });
}

function records(value: string): string[] {
  if (!value) return [];
  if (!value.endsWith("\0")) throw new Error("Incomplete Git path data");
  return value.slice(0, -1).split("\0");
}

const rawDiff = [
  "diff",
  "--raw",
  "-z",
  "--no-renames",
  "--no-relative",
  "--no-ext-diff",
  "--no-textconv",
  "--ignore-submodules=none",
];
const regular = "(?:000000|100644|100755)";
const rawHeader = new RegExp(
  `^:${regular} ${regular} [0-9a-f]+ [0-9a-f]+ [AMD]$`,
);

function changedPaths(root: string, base: string, head: string, io: ScopeIO): string[] | null {
  if (
    records(io.git(root, "ls-files", "-v", "-z")).some((item) =>
      /^[a-zS] /.test(item),
    )
  ) {
    return null;
  }
  if (
    records(io.git(root, "ls-files", "--stage", "-z")).some((item) =>
      item.startsWith("160000 "),
    )
  ) {
    return null;
  }

  const changed = new Map<string, string>();
  function add(file: unknown) {
    if (!portable(file)) return false;
    const key = file.toLowerCase();
    if (changed.has(key) && changed.get(key) !== file) return false;
    changed.set(key, file);
    return changed.size <= MAX_CHANGED;
  }

  for (const span of [[base, head], ["--cached", head], []]) {
    const changes = records(io.git(root, ...rawDiff, ...span, "--"));
    if (changes.length % 2 !== 0) return null;
    for (let i = 0; i < changes.length; i += 2) {
      const header = changes[i];
      if (header === undefined || !rawHeader.test(header) || !add(changes[i + 1])) return null;
    }
  }
  for (const file of records(
    io.git(root, "ls-files", "--others", "--exclude-standard", "-z"),
  )) {
    if (!add(file) || !io.isFile(io.join(root, file))) return null;
  }
  if (io.git(root, "rev-parse", "--verify", "HEAD^{commit}").trim() !== head)
    return null;
  return [...changed.values()];
}

export function localScopePlanCore(rootDir: string, manifest: unknown, base: unknown, config: unknown, io: ScopeIO): ScopePlan {
  if (typeof base !== "string" || !FULL_COMMIT.test(base)) {
    throw new Error("--local-base requires a full lowercase Git commit ID");
  }
  const full = normalizeManifest(manifest);
  const rules = policyRules(config, full);
  const root = io.realpath(rootDir);
  let changed: string[] | null;
  try {
    if (
      io.realpath(
        io.git(root, "rev-parse", "--show-toplevel").replace(/\r?\n$/, ""),
      ) !== root
    ) {
      throw new Error("not the worktree root");
    }
    const resolvedBase = io.git(
      root,
      "rev-parse",
      "--verify",
      `${base}^{commit}`,
    ).trim();
    if (resolvedBase !== base) throw new Error("not a commit ID");
    const head = io.git(root, "rev-parse", "--verify", "HEAD^{commit}").trim();
    changed = changedPaths(root, base, head, io);
  } catch {
    throw new Error(
      "Cannot determine local scope from the Git worktree root and pinned base",
    );
  }
  const scope = {
    kind: "local-only" as const,
    base,
    selection: "full" as const,
    changedFileCount: changed?.length ?? null,
  };
  const fallback = (reason: FallbackReason): ScopePlan => ({
    manifest: full,
    scope: { ...scope, reason },
  });

  if (!changed) return fallback("uncertain-change-set");
  if (!changed.length) return fallback("no-changes");
  const selected = new Set<string>();
  for (const file of changed) {
    const matches = rules.filter((rule) =>
      rule.prefix ? file.startsWith(rule.path) : file === rule.path,
    );
    if (!matches.length) return fallback("unmapped-path");
    for (const rule of matches) {
      for (const id of rule.gates) selected.add(id);
    }
  }

  return {
    manifest: {
      version: 1,
      gates: full.gates.filter(({ id }) => selected.has(id)),
    },
    scope: { ...scope, selection: "mapped", reason: "mapped-paths" },
  };
}
