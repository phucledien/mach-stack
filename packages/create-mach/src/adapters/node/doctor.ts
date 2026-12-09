import { spawnSync } from "node:child_process";
import { accessSync, constants, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { DoctorProbe, DoctorProbeResult, DoctorTool } from "@mach-stack/preset-sdk";

const TIMEOUT_MS = 5000;
const OUTPUT_LIMIT = 4096;

function within(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === "" || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep));
}

function safeDirectories(root: string): string[] {
  const dirs = new Set<string>();
  for (const entry of (process.env.PATH ?? "").split(path.delimiter)) {
    // Never resolve relative PATH entries against the invocation or project cwd.
    if (!path.isAbsolute(entry) || within(root, path.resolve(entry))) continue;
    try {
      const dir = realpathSync(entry);
      if (!within(root, dir) && statSync(dir).isDirectory()) dirs.add(dir);
    } catch {
      // Ignore missing entries; absence of an eligible executable is reported.
    }
  }
  return [...dirs];
}

function executable(root: string, directories: readonly string[], tool: DoctorTool): string | undefined {
  for (const dir of directories) {
    const candidate = path.join(dir, tool);
    try {
      const file = realpathSync(candidate);
      if (within(root, file) || !statSync(file).isFile()) continue;
      accessSync(file, constants.X_OK);
      return file;
    } catch {
      // Search the next explicitly inherited absolute directory.
    }
  }
  return undefined;
}

function probeTool(root: string, scratch: string, directories: readonly string[], tool: DoctorTool): DoctorProbeResult {
  // Runtime check as well as the closed TS union, before selecting any executable.
  if (tool !== "node" && tool !== "bun" && tool !== "go") return { status: "probe-error" };
  const file = executable(root, directories, tool);
  if (file === undefined) return { status: "missing" };
  if (tool === "go") {
    // GOTELEMETRY is a read-only go env value, not an override. Seed the
    // documented telemetry configuration directory before Go starts, otherwise
    // its default local mode can launch a child that races scratch cleanup.
    // Go uses HOME/Library/Application Support on Darwin, XDG_CONFIG_HOME on Linux.
    const config = process.platform === "darwin" ? path.join(scratch, "Library", "Application Support") : scratch;
    const telemetry = path.join(config, "go", "telemetry");
    mkdirSync(telemetry, { recursive: true, mode: 0o700 });
    writeFileSync(path.join(telemetry, "mode"), "off", { mode: 0o600 });
  }
  const result = spawnSync(file, tool === "go" ? ["version"] : ["--version"], {
    cwd: scratch,
    shell: false,
    timeout: TIMEOUT_MS,
    killSignal: "SIGKILL",
    maxBuffer: OUTPUT_LIMIT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    // Start from an allowlist, not the inherited project environment.
    env: {
      PATH: directories.join(path.delimiter),
      HOME: scratch, TMPDIR: scratch, XDG_CONFIG_HOME: scratch, XDG_CACHE_HOME: scratch,
      LANG: "C", LC_ALL: "C",
      GOENV: "off", GOTOOLCHAIN: "local", GOWORK: "off", GOFLAGS: "",
      GOPROXY: "off", GOSUMDB: "off", GOVCS: "*:off",
    },
  });
  const errorCode = result.error && "code" in result.error ? result.error.code : undefined;
  if (errorCode === "ETIMEDOUT") return { status: "timed-out" };
  if (errorCode === "ENOBUFS") return { status: "invalid-output" };
  if (result.error || result.status !== 0 || result.signal !== null) return { status: "probe-error" };
  if (result.stderr !== "" || result.stdout.length > OUTPUT_LIMIT) return { status: "invalid-output" };
  return { status: "observed", stdout: result.stdout };
}

/** Probe only trusted installed executables, from a neutral cwd outside the project. */
export function withDoctorProbe<T>(projectRoot: string, inspect: (probe: DoctorProbe) => T): T {
  if (process.platform !== "linux" && process.platform !== "darwin")
    throw new Error("Doctor native probes currently support Linux and macOS only");
  if (typeof projectRoot !== "string" || !projectRoot.trim() || projectRoot.includes("\0"))
    throw new Error("Doctor requires an explicit project directory");
  const root = realpathSync(projectRoot);
  if (!statSync(root).isDirectory()) throw new Error("Doctor project root must be a directory");
  const temp = realpathSync(tmpdir());
  if (within(root, temp)) throw new Error("Doctor temporary directory must be outside the project root");
  const directories = safeDirectories(root);
  const scratch = mkdtempSync(path.join(temp, "mach-doctor-"));
  try {
    return inspect((tool) => probeTool(root, scratch, directories, tool));
  } finally {
    // Bounded retry for transient filesystem contention; persistent failure still throws.
    rmSync(scratch, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
  }
}
