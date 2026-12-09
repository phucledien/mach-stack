import { normalizeManifest } from "../domain/gate-manifest.ts";
import type { GateManifest } from "../domain/gate-manifest.ts";
import type { Cancellation, RunGates, ToolVersion } from "../ports/verification.ts";

const MAX_TOOLS = 8;
const MAX_TIMEOUT_MS = 5000;
const MAX_ARGS = 16;
const MAX_ARG_LENGTH = 1024;

export function normalizeTools(config: unknown): GateManifest | undefined {
  if (config === undefined) return undefined;
  if (
    !config ||
    typeof config !== "object" ||
    Array.isArray(config) ||
    Object.keys(config).length !== 2 ||
    !Object.hasOwn(config, "version") ||
    !Object.hasOwn(config, "tools") ||
    !("version" in config) || !("tools" in config) ||
    config.version !== 1 ||
    !Array.isArray(config.tools) ||
    config.tools.length === 0 ||
    config.tools.length > MAX_TOOLS
  ) {
    throw new Error(
      `Expected tool manifest version 1 and 1–${MAX_TOOLS} tools`,
    );
  }
  const plan = normalizeManifest({ version: 1, gates: config.tools });
  for (const tool of plan.gates) {
    if (
      tool.timeoutMs > MAX_TIMEOUT_MS ||
      tool.argv.length > MAX_ARGS ||
      tool.argv.some((arg) => arg.length > MAX_ARG_LENGTH) ||
      tool.cwd.length > 240
    ) {
      throw new Error(`Tool probe ${tool.id} exceeds the command limits`);
    }
  }
  return plan;
}

export const isVersionLine = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= 128 &&
  /[0-9]/.test(value) &&
  !/[^ -~]/.test(value) &&
  value.trim() === value;

export async function observeToolsCore(root: string, plan: GateManifest, signal: Cancellation | undefined, runGates: RunGates): Promise<ToolVersion[]> {
  // Probe one at a time so invalid output stops before the next tool starts.
  const versions: ToolVersion[] = [];
  for (const gate of plan.gates) {
    const {
      gates: [result],
    } = await runGates(root, { version: 1, gates: [gate] }, { signal });
    if (!result) throw new Error(`Tool probe ${gate.id}: missing result`);
    if (result.status !== "passed" || signal?.aborted) {
      throw new Error(
        `Tool probe ${gate.id}: ${signal?.aborted ? "canceled" : result.status}`,
      );
    }
    const version = result.stdout.text.replace(/\r?\n$/, "");
    if (result.stdout.truncated || !isVersionLine(version)) {
      throw new Error(
        `Tool probe ${gate.id}: expected one short version line on stdout`,
      );
    }
    versions.push({ id: gate.id, version });
  }
  return versions;
}
