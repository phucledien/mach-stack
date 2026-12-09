import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, realpathSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { isolatedContainerArgs, isolatedManifest, isolationProfile } from "../../domain/isolated-gates.ts";
import type { IsolationProfile } from "../../domain/isolated-gates.ts";
import type { Gate } from "../../domain/gate-manifest.ts";
import type { GateResult, PassedGate, RunReport } from "../../domain/verification-types.ts";
import { gateResult } from "../../operations/runner.ts";
import { stageProtectedCandidate } from "./protected-snapshot.ts";
import type { SnapshotRequest, SnapshotResult } from "./protected-snapshot.ts";

export type IsolatedRequest = Readonly<{
  snapshot: SnapshotRequest;
  dockerExecutable: string;
  image: string;
  requiredManifest: unknown;
  profile?: IsolationProfile;
}>;
export type IsolatedResult =
  | Extract<SnapshotResult, { status: "denied" }>
  | Readonly<{
      status: "executed";
      ownership: Extract<SnapshotResult, { status: "staged" }>["ownership"];
      tree: string;
      image: string;
      profile: IsolationProfile;
      report: RunReport;
    }>;

const OUTPUT_LIMIT = 64 * 1024;

/** Trusted Linux host, Docker daemon, image and independently resolved plan only.
 * Never pass a candidate-supplied manifest, Docker endpoint or image to this API.
 * No local execution fallback.
 */
export function runIsolatedRequiredGates(request: IsolatedRequest): IsolatedResult {
  if (process.platform !== "linux") throw new Error("Isolated execution requires Linux");
  const uid = process.getuid?.(), gid = process.getgid?.();
  if (uid === undefined || gid === undefined || uid <= 0 || gid <= 0) {
    throw new Error("Isolated execution requires a nonroot host identity");
  }
  if (!/^sha256:[0-9a-f]{64}(?![\s\S])/.test(request.image)) throw new Error("Expected immutable local image ID");
  const manifest = isolatedManifest(request.requiredManifest);
  const profile = isolationProfile(request.profile);
  if (!path.isAbsolute(request.dockerExecutable)) throw new Error("Expected absolute trusted Docker executable");
  const executable = realpathSync(request.dockerExecutable);
  if (!statSync(executable).isFile()) throw new Error("Expected trusted Docker executable");
  const staged = stageProtectedCandidate(request.snapshot);
  if (staged.status === "denied") return staged;
  let config: string | undefined;
  try {
    config = mkdtempSync(path.join(realpathSync(request.snapshot.workspaceParent), "mach-docker-"));
    const configRoot = config;
    function docker(args: string[], timeout = 10_000, maxBuffer = OUTPUT_LIMIT) {
      return spawnSync(executable, ["--host", "unix:///var/run/docker.sock", "--config", configRoot, ...args], {
        cwd: configRoot,
        env: { PATH: "/usr/bin:/bin", HOME: configRoot, DOCKER_CONFIG: configRoot, LC_ALL: "C" },
        encoding: "utf8", timeout, maxBuffer, killSignal: "SIGKILL",
        stdio: ["ignore", "pipe", "pipe"],
      });
    }
    function checked(args: string[], timeout?: number): string {
      const result = docker(args, timeout);
      if (result.error || result.status !== 0 || result.signal !== null) throw new Error("Docker infrastructure operation failed: " + args[0]);
      return result.stdout.trim();
    }
    const imageInfo = checked(["image", "inspect", "--format", "{{json .}}", request.image]);
    const image: unknown = JSON.parse(imageInfo);
    if (image === null || typeof image !== "object" || !("Id" in image) || image.Id !== request.image ||
        !("Os" in image) || image.Os !== "linux" || !("Config" in image) ||
        image.Config === null || typeof image.Config !== "object" ||
        ("Volumes" in image.Config && image.Config.Volumes !== null &&
          (typeof image.Config.Volumes !== "object" || Object.keys(image.Config.Volumes).length > 0))) {
      throw new Error("Unapproved image metadata or image-declared volumes");
    }

    function run(gate: Gate): GateResult {
      const name = "mach-gate-" + randomUUID();
      const args = isolatedContainerArgs(request.image, stagedRoot, name, hostUid, hostGid, gate, profile);
      let created = false;
      try {
        const result = docker(args);
        if (result.error || result.status !== 0 || result.signal !== null ||
            !/^[0-9a-f]{64}$/.test(result.stdout.trim())) {
          throw new Error("Docker container creation failed");
        }
        created = true;
        const execution = docker(["start", "--attach", name], gate.timeoutMs);
        const stdout = { text: execution.stdout ?? "", truncated: !!execution.error };
        const stderr = { text: execution.stderr ?? "", truncated: !!execution.error };
        if (execution.error || execution.signal !== null) {
          const timeout = execution.error && "code" in execution.error && execution.error.code === "ETIMEDOUT";
          return gateResult(gate.id, timeout ? "timed-out" : "infrastructure-error", null,
            null, stdout, stderr, timeout ? "isolated gate deadline exceeded" : "isolated gate attachment failed or output exceeded limit");
        }
        const state: unknown = JSON.parse(checked(["container", "inspect", "--format", "{{json .State}}", name]));
        if (state === null || typeof state !== "object" || !("Status" in state) || state.Status !== "exited" ||
            !("ExitCode" in state) || typeof state.ExitCode !== "number" || !Number.isInteger(state.ExitCode) ||
            !("OOMKilled" in state) || state.OOMKilled !== false || !("Error" in state) || state.Error !== "" ||
            execution.status !== state.ExitCode) {
          return gateResult(gate.id, "infrastructure-error", null, null, stdout, stderr, "unconfirmed isolated exit");
        }
        return gateResult(gate.id, state.ExitCode === 0 ? "passed" : "failed", state.ExitCode, null, stdout, stderr);
      } finally {
        // On uncertain create outcome also attempt removal by its unique name.
        // Never return a passing report if confirmed container cleanup fails.
        const removal = docker(["container", "rm", "--force", name]);
        if (created && (removal.error || removal.status !== 0 || removal.signal !== null)) {
          throw new Error("Unable to confirm isolated container cleanup");
        }
      }
    }
    const stagedRoot = staged.root, hostUid = uid, hostGid = gid;
    const gates = manifest.gates.map(run);
    const report: RunReport = gates.every((gate): gate is PassedGate => gate.status === "passed")
      ? { version: 1, status: "passed", gates }
      : { version: 1, status: "failed", gates };
    return Object.freeze({ status: "executed", ownership: staged.ownership, tree: staged.tree, image: request.image, profile, report });
  } finally {
    try {
      if (config) rmSync(config, { recursive: true, force: true });
    } finally {
      rmSync(staged.root, { recursive: true, force: true });
    }
  }
}
