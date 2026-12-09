// Checkout CLI process boundary; no verification or command selection logic.
import { spawn } from "node:child_process";
import { realpathSync, statSync } from "node:fs";

type StopSignal = "SIGINT" | "SIGTERM";

/** Stream output without a gate deadline. No stdin/TTY interaction is supported. */
export function runForeground(executable: string, argv: readonly string[], root: string): Promise<number> {
  if (process.platform !== "linux" && process.platform !== "darwin")
    throw new Error("Foreground Mach commands currently support Linux and macOS");
  const cwd = realpathSync(root);
  if (!statSync(cwd).isDirectory()) throw new Error("Expected a project directory");
  const child = spawn(executable, [...argv], {
    cwd, shell: false, detached: true, stdio: ["ignore", "inherit", "inherit"],
  });
  return new Promise((resolve, reject) => {
    let stopped: StopSignal | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;

    function signalGroup(signal: NodeJS.Signals): void {
      if (child.pid === undefined) return;
      try {
        process.kill(-child.pid, signal);
      } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "ESRCH"))
          console.error("Unable to signal command group:", error);
      }
    }

    function stop(signal: StopSignal): void {
      if (stopped !== undefined) {
        signalGroup("SIGKILL");
        return;
      }
      stopped = signal;
      signalGroup(signal);
      timer = setTimeout(() => signalGroup("SIGKILL"), 2000);
    }

    const interrupt = () => stop("SIGINT");
    const terminate = () => stop("SIGTERM");
    function cleanup(): void {
      if (timer !== undefined) clearTimeout(timer);
      process.off("SIGINT", interrupt);
      process.off("SIGTERM", terminate);
    }

    process.on("SIGINT", interrupt);
    process.on("SIGTERM", terminate);
    child.once("error", (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    });
    child.once("close", (code, signal) => {
      if (settled) return;
      settled = true;
      // The direct child may exit before descendants in its process group.
      if (stopped !== undefined) signalGroup("SIGKILL");
      cleanup();
      resolve(stopped === "SIGINT" ? 130 : stopped === "SIGTERM" ? 143 :
        signal === "SIGINT" ? 130 : signal === "SIGTERM" ? 143 : code ?? 1);
    });
  });
}
