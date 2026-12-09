import { normalizeManifest } from "../domain/gate-manifest.ts";
import type { CapturedStream, GateResult, GateStatus, PassedGate, RunOptions, RunnerIO, RunReport } from "../ports/verification.ts";

const empty = (): CapturedStream => ({ text: "", truncated: false });

// Central construction of native gate results. A passing gate can only have a zero
// exit code and no signal or error message. Invalid adapter observations fail closed.
export function gateResult(id: string, status: GateStatus, exitCode: number | null, signal: string | null,
  stdout: CapturedStream, stderr: CapturedStream, message?: string): GateResult {
  if (status === "passed") {
    if (exitCode !== 0 || signal !== null || message)
      throw new Error("Invalid passing gate result");
    return { id, status, exitCode, signal, stdout, stderr };
  }
  return { id, status, exitCode, signal, stdout, stderr, ...(message ? { message } : {}) };
}

export function unstarted(id: string, status: "skipped" | "infrastructure-error", message: string): GateResult {
  return gateResult(id, status, null, null, empty(), empty(), message);
}

export async function runGatesCore(rootDirectory: string, manifest: unknown, { signal }: RunOptions, io: RunnerIO): Promise<RunReport> {
  const { gates } = normalizeManifest(manifest);
  const root = io.realpath(rootDirectory);
  if (!io.isDirectory(root)) throw new Error("Project root is not a directory");
  const results: GateResult[] = [];
  for (const gate of gates) {
    const result = signal?.aborted
      ? unstarted(gate.id, "skipped", "run canceled before gate start")
      : await io.execute(root, gate, signal);
    if (result.id !== gate.id) throw new Error("Gate adapter returned a mismatched gate ID");
    results.push(result);
  }
  if (results.every((r): r is PassedGate => r.status === "passed"))
    return { version: 1, status: "passed", gates: results };
  return { version: 1, status: "failed", gates: results };
}
