import { execFileSync } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { normalizeManifest } from "./runner.mjs";

const FULL_COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})(?![\s\S])/;
const MAX_CHANGED = 2048;
const MAX_RULES = 64;
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function fields(value, names) {
  return (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === names.length &&
    names.every((name) => Object.hasOwn(value, name))
  );
}

function portable(file) {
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

function policyRules(config, manifest) {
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
  const seen = new Set();
  return config.rules.map((rule) => {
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
      rule.gates.some((id) => !known.has(id))
    ) {
      throw new Error(
        "Invalid local scope path, duplicate rule or gate selection",
      );
    }
    seen.add(key);
    return { path: rule.path, prefix, gates: [...rule.gates] };
  });
}

function git(root, ...args) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
  );
  return utf8.decode(
    execFileSync(
      "git",
      [
        "--no-replace-objects",
        "--no-optional-locks",
        "-c",
        "core.fsmonitor=false",
        ...args,
      ],
      {
        cwd: root,
        env,
        maxBuffer: 1024 * 1024,
        timeout: 10_000,
        stdio: ["ignore", "pipe", "pipe"],
      },
    ),
  );
}

function records(value) {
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

function changedPaths(root, base, head) {
  if (
    records(git(root, "ls-files", "-v", "-z")).some((item) =>
      /^[a-zS] /.test(item),
    )
  ) {
    return null;
  }
  if (
    records(git(root, "ls-files", "--stage", "-z")).some((item) =>
      item.startsWith("160000 "),
    )
  ) {
    return null;
  }

  const changed = new Map();
  function add(file) {
    if (!portable(file)) return false;
    const key = file.toLowerCase();
    if (changed.has(key) && changed.get(key) !== file) return false;
    changed.set(key, file);
    return changed.size <= MAX_CHANGED;
  }

  for (const span of [[base, head], ["--cached", head], []]) {
    const changes = records(git(root, ...rawDiff, ...span, "--"));
    if (changes.length % 2 !== 0) return null;
    for (let i = 0; i < changes.length; i += 2) {
      if (!rawHeader.test(changes[i]) || !add(changes[i + 1])) return null;
    }
  }
  for (const file of records(
    git(root, "ls-files", "--others", "--exclude-standard", "-z"),
  )) {
    if (!add(file) || !lstatSync(path.join(root, file)).isFile()) return null;
  }
  if (git(root, "rev-parse", "--verify", "HEAD^{commit}").trim() !== head)
    return null;
  return [...changed.values()];
}

export function localScopePlan(rootDir, manifest, base, config) {
  if (typeof base !== "string" || !FULL_COMMIT.test(base)) {
    throw new Error("--local-base requires a full lowercase Git commit ID");
  }
  const full = normalizeManifest(manifest);
  const rules = policyRules(config, full);
  const root = realpathSync(rootDir);
  let changed;
  try {
    if (
      realpathSync(
        git(root, "rev-parse", "--show-toplevel").replace(/\r?\n$/, ""),
      ) !== root
    ) {
      throw new Error("not the worktree root");
    }
    const resolvedBase = git(
      root,
      "rev-parse",
      "--verify",
      `${base}^{commit}`,
    ).trim();
    if (resolvedBase !== base) throw new Error("not a commit ID");
    const head = git(root, "rev-parse", "--verify", "HEAD^{commit}").trim();
    changed = changedPaths(root, base, head);
  } catch {
    throw new Error(
      "Cannot determine local scope from the Git worktree root and pinned base",
    );
  }
  const scope = {
    kind: "local-only",
    base,
    selection: "full",
    changedFileCount: changed?.length ?? null,
  };
  const fallback = (reason) => ({
    manifest: full,
    scope: { ...scope, reason },
  });

  if (!changed) return fallback("uncertain-change-set");
  if (!changed.length) return fallback("no-changes");
  const selected = new Set();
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
