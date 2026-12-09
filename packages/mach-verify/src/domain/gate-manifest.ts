const MAX_TIMEOUT_MS = 120_000;
export type Gate = { id: string; argv: [string, ...string[]]; cwd: string; timeoutMs: number };
export type GateManifest = { version: 1; gates: Gate[] };

function exactFields(value: unknown, expected: readonly string[]): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === expected.length &&
    expected.every((key) => Object.hasOwn(value, key))
  );
}

export function normalizeManifest(manifest: unknown): GateManifest {
  if (
    !exactFields(manifest, ["version", "gates"]) ||
    manifest.version !== 1 ||
    !Array.isArray(manifest.gates) ||
    manifest.gates.length === 0 ||
    manifest.gates.length > 64
  ) {
    throw new Error("Expected version 1 and 1–64 required gates");
  }
  const ids = new Set<string>();
  const gates: Gate[] = [];
  const input: readonly unknown[] = manifest.gates;
  for (const gate of input) {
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
      typeof gate.argv[0] !== "string" || !gate.argv[0].trim()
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
      typeof gate.timeoutMs !== "number" || !Number.isSafeInteger(gate.timeoutMs) ||
      gate.timeoutMs < 1 ||
      gate.timeoutMs > MAX_TIMEOUT_MS
    ) {
      throw new Error(
        `${gate.id}: timeoutMs must be between 1 and ${MAX_TIMEOUT_MS}`,
      );
    }
    const args: unknown[] = gate.argv;
    // All elements have been validated above, including the executable.
    const argv = args as [string, ...string[]];
    gates.push({ id: gate.id, argv: [...argv], cwd: gate.cwd, timeoutMs: gate.timeoutMs });
  }
  return { version: 1, gates };
}
