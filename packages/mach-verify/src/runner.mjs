import { spawn } from "node:child_process";
import { realpathSync, statSync } from "node:fs";
import path from "node:path";

const MAX_TIMEOUT_MS = 120_000;
const OUTPUT_LIMIT = 64 * 1024;

function exactFields(value, expected) {
  return (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === expected.length &&
    expected.every((key) => Object.hasOwn(value, key))
  );
}

export function normalizeManifest(manifest) {
  if (
    !exactFields(manifest, ["version", "gates"]) ||
    manifest.version !== 1 ||
    !Array.isArray(manifest.gates) ||
    manifest.gates.length === 0 ||
    manifest.gates.length > 64
  ) {
    throw new Error("Expected version 1 and 1–64 required gates");
  }
  const ids = new Set();
  for (const gate of manifest.gates) {
    if (
      !exactFields(gate, ["id", "argv", "cwd", "timeoutMs"]) ||
      typeof gate.id !== "string" ||
      !/^[a-z][a-z0-9-]{0,63}$/.test(gate.id) ||
      ids.has(gate.id)
    ) {
      throw new Error(
        "Expected a unique lowercase gate ID and exactly id, argv, cwd, timeoutMs",
      );
    }
    ids.add(gate.id);
    if (
      !Array.isArray(gate.argv) ||
      gate.argv.length === 0 ||
      gate.argv.some((arg) => typeof arg !== "string" || arg.includes("\0")) ||
      !gate.argv[0].trim()
    ) {
      throw new Error(
        `${gate.id}: argv must contain an executable and literal string arguments`,
      );
    }
    if (
      typeof gate.cwd !== "string" ||
      (gate.cwd !== "." &&
        (gate.cwd.includes("\\") ||
          gate.cwd.includes(":") ||
          gate.cwd.includes("\0") ||
          !gate.cwd
            .split("/")
            .every((part) => part && part !== "." && part !== "..")))
    ) {
      throw new Error(
        `${gate.id}: cwd must be relative to the explicit project root`,
      );
    }
    if (
      !Number.isSafeInteger(gate.timeoutMs) ||
      gate.timeoutMs < 1 ||
      gate.timeoutMs > MAX_TIMEOUT_MS
    ) {
      throw new Error(
        `${gate.id}: timeoutMs must be between 1 and ${MAX_TIMEOUT_MS}`,
      );
    }
  }
  return {
    version: 1,
    gates: manifest.gates.map(({ id, argv, cwd, timeoutMs }) => ({
      id,
      argv: [...argv],
      cwd,
      timeoutMs,
    })),
  };
}

function streamCapture(stream) {
  let bytes = 0;
  let truncated = false;
  const chunks = [];
  stream?.on("data", (chunk) => {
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

function gateCwd(root, selector) {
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

const empty = () => ({ text: "", truncated: false });
function unstarted(id, status, message) {
  return {
    id,
    status,
    exitCode: null,
    signal: null,
    stdout: empty(),
    stderr: empty(),
    message,
  };
}

async function executeGate(root, gate, cancellation) {
  const processGroup = process.platform !== "win32";
  let child;
  try {
    child = spawn(gate.argv[0], gate.argv.slice(1), {
      cwd: gateCwd(root, gate.cwd),
      shell: false,
      detached: processGroup,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    return unstarted(gate.id, "infrastructure-error", error.message);
  }
  const stdout = streamCapture(child.stdout);
  const stderr = streamCapture(child.stderr);
  return new Promise((resolve) => {
    let done = false;
    function finish(status, exitCode = null, signal = null, message) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      cancellation?.removeEventListener("abort", cancel);
      resolve({
        id: gate.id,
        status,
        exitCode,
        signal,
        stdout: stdout(),
        stderr: stderr(),
        ...(message ? { message } : {}),
      });
    }
    function stop(status, message) {
      try {
        if (child.pid && processGroup) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch (error) {
        if (error.code !== "ESRCH")
          message += `; unable to stop command: ${error.message}`;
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

export async function runGates(rootDirectory, manifest, { signal } = {}) {
  const { gates } = normalizeManifest(manifest);
  const root = realpathSync(rootDirectory);
  if (!statSync(root).isDirectory())
    throw new Error("Project root is not a directory");
  const results = [];
  for (const gate of gates) {
    results.push(
      signal?.aborted
        ? unstarted(gate.id, "skipped", "run canceled before gate start")
        : await executeGate(root, gate, signal),
    );
  }
  return {
    version: 1,
    status: results.every((r) => r.status === "passed") ? "passed" : "failed",
    gates: results,
  };
}
