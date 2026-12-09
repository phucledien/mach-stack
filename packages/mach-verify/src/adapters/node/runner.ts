import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import type { Readable } from "node:stream";
import type { Gate } from "../../domain/gate-manifest.ts";
import type { CapturedStream, Cancellation, GateResult, GateStatus, RunnerIO, RunOptions, RunReport } from "../../ports/verification.ts";
import { realpathSync, statSync } from "node:fs";
import path from "node:path";
import { normalizeManifest } from "../../domain/gate-manifest.ts";
export { normalizeManifest };
import { gateResult, runGatesCore, unstarted } from "../../operations/runner.ts";

const OUTPUT_LIMIT = 64 * 1024;

function streamCapture(stream: Readable | null): () => CapturedStream {
  let bytes = 0;
  let truncated = false;
  const chunks: Buffer[] = [];
  stream?.on("data", (chunk: Buffer) => {
    const remaining = OUTPUT_LIMIT - bytes;
    const take = Math.min(chunk.length, remaining);
    if (take > 0) {
      chunks.push(Buffer.from(chunk.subarray(0, take)));
      bytes += take;
    }
    if (take < chunk.length) truncated = true;
  });
  return () => ({
    text: Buffer.concat(chunks, bytes).toString("utf8"),
    truncated,
  });
}

function gateCwd(root: string, selector: string): string {
  const cwd = realpathSync(path.resolve(root, selector));
  const relative = path.relative(root, cwd);
  if (
    path.isAbsolute(relative) ||
    relative === ".." ||
    relative.startsWith(".." + path.sep)
  ) {
    throw new Error("gate cwd resolves outside the project root");
  }
  if (!statSync(cwd).isDirectory())
    throw new Error("gate cwd is not a directory");
  return cwd;
}

async function executeGate(root: string, gate: Gate, cancellation: Cancellation | undefined): Promise<GateResult> {
  const processGroup = process.platform !== "win32";
  let child: ChildProcess;
  try {
    child = spawn(gate.argv[0], gate.argv.slice(1), {
      cwd: gateCwd(root, gate.cwd),
      shell: false,
      detached: processGroup,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    return unstarted(gate.id, "infrastructure-error", error instanceof Error ? error.message : String(error));
  }
  const stdout = streamCapture(child.stdout);
  const stderr = streamCapture(child.stderr);
  return new Promise<GateResult>((resolve) => {
    let done = false;
    function finish(status: GateStatus, exitCode: number | null = null, signal: string | null = null, message?: string) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      cancellation?.removeEventListener("abort", cancel);
      resolve(gateResult(gate.id, status, exitCode, signal, stdout(), stderr(), message));
    }
    function stop(status: "canceled" | "timed-out", message: string) {
      try {
        if (child.pid && processGroup) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "ESRCH"))
          message += `; unable to stop command: ${error instanceof Error ? error.message : String(error)}`;
      }
      finish(status, null, null, message);
      child.stdout?.destroy();
      child.stderr?.destroy();
      child.unref();
    }
    function cancel() {
      stop("canceled", "gate canceled");
    }
    const timer = setTimeout(
      () => stop("timed-out", `gate exceeded ${gate.timeoutMs} ms`),
      gate.timeoutMs,
    );
    child.on("error", (error) =>
      finish("infrastructure-error", null, null, error.message),
    );
    child.on("close", (code, signal) =>
      finish(code === 0 ? "passed" : "failed", code, signal),
    );
    cancellation?.addEventListener("abort", cancel, { once: true });
    if (cancellation?.aborted) cancel();
  });
}

const io: RunnerIO = {
  realpath: realpathSync,
  isDirectory: (root) => statSync(root).isDirectory(),
  execute: executeGate,
};

export function runGates(rootDirectory: string, manifest: unknown, options: RunOptions = {}): Promise<RunReport> {
  return runGatesCore(rootDirectory, manifest, options, io);
}
