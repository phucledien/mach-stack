import { execFileSync } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { localScopePlanCore } from "../../operations/local-scope.ts";
import { authorizeProtectedChanges } from "../../domain/protected-ownership.ts";
import type { ScopeIO } from "../../ports/scope.ts";
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function git(root: string, ...args: string[]): string {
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


const io: ScopeIO = { realpath: realpathSync, git, isFile: (file) => lstatSync(file).isFile(), join: path.join };
export function localScopePlan(rootDir: string, manifest: unknown, base: unknown, config: unknown) {
  return localScopePlanCore(rootDir, manifest, base, config, io);
}

// P4a committed-object observation. Unlike local scope, no worktree state,
// candidate config, untracked paths or scope fallback is used.
export function checkProtectedChanges(rootDir: string, policy: unknown, base: unknown, head: unknown, approvals: unknown) {
  const commit = /^(?:[0-9a-f]{40}|[0-9a-f]{64})(?![\s\S])/;
  if (typeof base !== "string" || typeof head !== "string" ||
      !commit.test(base) || !commit.test(head) || base.length !== head.length) {
    throw new Error("Expected pinned Git commits");
  }
  const root = realpathSync(rootDir);
  if (git(root, "rev-parse", "--verify", base + "^{commit}").trim() !== base ||
      git(root, "rev-parse", "--verify", head + "^{commit}").trim() !== head) {
    throw new Error("Expected exact Git commit objects");
  }
  const raw = git(root, "diff", "--raw", "-z", "--no-abbrev", "--no-renames", "--no-relative",
    "--no-ext-diff", "--no-textconv", "--ignore-submodules=none", "--no-color", base, head, "--");
  return authorizeProtectedChanges(policy, base, head, raw, approvals);
}
