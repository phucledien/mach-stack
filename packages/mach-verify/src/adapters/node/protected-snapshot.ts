import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { authorizeProtectedChanges } from "../../domain/protected-ownership.ts";
import type { OwnershipDecision } from "../../domain/protected-ownership.ts";
import { MAX_SNAPSHOT_BLOB, MAX_SNAPSHOT_BYTES, MAX_SNAPSHOT_INVENTORY, parseSnapshotInventory } from "../../domain/protected-snapshot.ts";

export type SnapshotRequest = Readonly<{
  repository: string;
  workspaceParent: string;
  gitExecutable: string;
  base: string;
  head: string;
  policy: unknown;
  approvals: unknown;
  expectedTree?: string;
  requireUnchangedProtectedInputs?: boolean;
}>;
export type SnapshotResult =
  | Readonly<{ status: "denied"; ownership: OwnershipDecision }>
  | Readonly<{ status: "staged"; ownership: OwnershipDecision; tree: string; root: string; files: number; bytes: number }>;

const commitId = /^(?:[0-9a-f]{40}|[0-9a-f]{64})(?![\s\S])/;
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function trustedDirectory(value: string): string {
  if (!path.isAbsolute(value)) throw new Error("Expected absolute trusted directory");
  const result = realpathSync(value);
  if (!statSync(result).isDirectory()) throw new Error("Expected trusted directory");
  return result;
}

/** Stage data only. Never execute candidate code or read candidate configuration.
 * The caller independently controls the Git binary, bare repository, policy,
 * approvals, workspace parent and its lifetime. Not an execution sandbox.
 */
export function stageProtectedCandidate(request: SnapshotRequest): SnapshotResult {
  if (process.platform !== "linux" && process.platform !== "darwin") throw new Error("Unsupported snapshot platform");
  const { base, head, policy, approvals } = request;
  if (!commitId.test(base) || !commitId.test(head) || base.length !== head.length) {
    throw new Error("Expected pinned Git commits");
  }
  const repo = trustedDirectory(request.repository);
  const parent = trustedDirectory(request.workspaceParent);
  const relative = path.relative(repo, parent);
  if (relative === "" || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep))) {
    throw new Error("Workspace parent must be outside the object repository");
  }
  if (!path.isAbsolute(request.gitExecutable)) throw new Error("Expected absolute trusted Git executable");
  const executable = realpathSync(request.gitExecutable);
  if (!statSync(executable).isFile()) throw new Error("Expected trusted Git executable");
  const deadline = Date.now() + 60_000;
  function git(args: string[], maxBuffer = MAX_SNAPSHOT_INVENTORY): Buffer {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("Snapshot deadline exceeded");
    return execFileSync(executable, [
      "--no-pager", "--no-replace-objects", "--git-dir=" + repo,
      "-c", "core.fsmonitor=false", "-c", "protocol.allow=never", ...args,
    ], {
      cwd: repo,
      env: { PATH: "/usr/bin:/bin", LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: "/dev/null", GIT_TERMINAL_PROMPT: "0", GIT_NO_LAZY_FETCH: "1",
        GIT_OPTIONAL_LOCKS: "0" },
      maxBuffer, timeout: Math.min(remaining, 10_000), stdio: ["ignore", "pipe", "pipe"],
    });
  }
  const gitText = (args: string[]) => decoder.decode(git(args));
  if (gitText(["rev-parse", "--is-bare-repository"]).trim() !== "true" ||
      realpathSync(gitText(["rev-parse", "--absolute-git-dir"]).trim()) !== repo ||
      gitText(["rev-parse", "--is-shallow-repository"]).trim() !== "false") {
    throw new Error("Expected independently managed non-shallow bare Git repository");
  }
  for (const revision of [base, head]) {
    if (gitText(["rev-parse", "--verify", revision + "^{commit}"]).trim() !== revision) {
      throw new Error("Expected exact Git commit objects");
    }
  }
  // This slice expects a candidate that includes the independently chosen base.
  git(["merge-base", "--is-ancestor", base, head]);
  const raw = gitText(["diff", "--raw", "-z", "--no-abbrev", "--no-renames", "--no-relative",
    "--no-ext-diff", "--no-textconv", "--ignore-submodules=none", "--no-color", base, head, "--"]);
  const ownership = authorizeProtectedChanges(policy, base, head, raw, approvals);
  if (ownership.status !== "authorized") return Object.freeze({ status: "denied", ownership });
  if (request.requireUnchangedProtectedInputs && ownership.changes.some(change => change.owners.length > 0)) {
    throw new Error("Protected input change requires a supported contract transition");
  }
  const tree = gitText(["rev-parse", "--verify", head + "^{tree}"]).trim();
  if (!commitId.test(tree) || tree.length !== head.length) throw new Error("Invalid tree identity");
  if (request.expectedTree !== undefined && tree !== request.expectedTree) {
    throw new Error("Candidate tree differs from independent expected tree");
  }
  const inventory = parseSnapshotInventory(gitText(["ls-tree", "-r", "-t", "-z", "--full-tree", tree]), head.length);
  const root = mkdtempSync(path.join(parent, "mach-candidate-"));
  let files = 0;
  let bytes = 0;
  try {
    chmodSync(root, 0o700);
    for (const entry of inventory) {
      if (Date.now() >= deadline) throw new Error("Snapshot deadline exceeded");
      const target = path.join(root, entry.path);
      if (entry.mode === "040000") {
        mkdirSync(target, { mode: 0o700 });
        continue;
      }
      const sizeText = gitText(["cat-file", "-s", entry.object]).trim();
      const size = Number(sizeText);
      if (!/^(?:0|[1-9][0-9]*)(?![\s\S])/.test(sizeText) || !Number.isSafeInteger(size) ||
          size > MAX_SNAPSHOT_BLOB || bytes + size > MAX_SNAPSHOT_BYTES) {
        throw new Error("Snapshot blob or total byte limit exceeded");
      }
      const content = git(["cat-file", "blob", entry.object], size + 1);
      const algorithm = head.length === 40 ? "sha1" : "sha256";
      const digest = createHash(algorithm).update("blob " + size + "\0").update(content).digest("hex");
      if (content.length !== size || digest !== entry.object) throw new Error("Snapshot blob identity mismatch");
      const mode = entry.mode === "100755" ? 0o700 : 0o600;
      writeFileSync(target, content, { flag: "wx", mode });
      chmodSync(target, mode);
      files++;
      bytes += size;
    }
    return Object.freeze({ status: "staged", ownership, tree, root, files, bytes });
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
}
