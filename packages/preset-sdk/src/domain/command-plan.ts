import { AdapterContractError } from "./language-adapter.ts";
import type { AdapterManifest, AdapterSelection, CommandArgv, LanguageRegistry, NativeCommand } from "./language-types.ts";

const commands = ["setup", "dev", "build", "fmt", "lint", "test"] as const;
type ToolchainRequirement = AdapterManifest["toolchains"][number];

export type NativeCommandPlan = Readonly<{
  schemaVersion: 1;
  language: string;
  adapterVersion: string;
  preset: Readonly<{ id: string; version: string }>;
  capabilities: readonly string[];
  command: NativeCommand;
  argv: CommandArgv;
  cwd: ".";
  shell: false;
  // Dev is long-lived, not a finite verification gate.
  timeoutMs: number | null;
  prerequisites: readonly ToolchainRequirement[];
}>;

function fail(code: string, message: string): never {
  throw new AdapterContractError(code, message);
}

const compare = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
const idPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?![\s\S])/;
const versionPattern = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?![\s\S])/;

function record(input: unknown, required: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  if (input === null || typeof input !== "object" || Array.isArray(input))
    fail("COMMAND_INVALID", "expected a JSON object");
  const value = input as Record<string, unknown>;
  if (required.some((key) => !Object.hasOwn(value, key)) ||
      Object.keys(value).some((key) => !required.includes(key) && !optional.includes(key)))
    fail("COMMAND_INVALID", "unexpected or missing fields");
  return value;
}

function token(value: unknown, pattern: RegExp, limit: number): string {
  if (typeof value !== "string" || value.length > limit || !pattern.test(value))
    fail("COMMAND_INVALID", "invalid identity");
  return value;
}

function selectionOf(input: unknown): AdapterSelection {
  const value = record(input, ["preset"], ["language", "adapterVersion", "capabilities"]);
  const preset = token(value.preset, idPattern, 64);
  const language = Object.hasOwn(value, "language") ? token(value.language, idPattern, 64) : undefined;
  const adapterVersion = Object.hasOwn(value, "adapterVersion") ? token(value.adapterVersion, versionPattern, 32) : undefined;
  let capabilities: string[] = [];
  if (Object.hasOwn(value, "capabilities")) {
    if (!Array.isArray(value.capabilities) || value.capabilities.length > 32)
      fail("COMMAND_INVALID", "capabilities must be an array of at most 32 IDs");
    capabilities = Array.from(value.capabilities, (id: unknown) => token(id, idPattern, 64)).sort(compare);
    if (new Set(capabilities).size !== capabilities.length)
      fail("COMMAND_INVALID", "duplicate capability");
  }
  return { preset, ...(language === undefined ? {} : { language }),
    ...(adapterVersion === undefined ? {} : { adapterVersion }), capabilities };
}

function commandOf(input: unknown): NativeCommand {
  for (const command of commands) if (input === command) return command;
  return fail("COMMAND_UNSUPPORTED", "unknown native command");
}

// Plans are metadata only. Executable lookup, root/symlink checks, environment,
// version probes and invocation belong to a later trusted execution boundary.
export function resolveNativeCommandPlan(registry: LanguageRegistry, selection: unknown, requested: unknown): NativeCommandPlan {
  const selected = selectionOf(selection);
  const command = commandOf(requested);
  const { manifest, preset } = registry.resolve(selected);
  const argv = preset.commands[command];
  if (!argv) fail("COMMAND_UNSUPPORTED", manifest.id + "/" + preset.id + "/" + command);
  const prerequisites = Object.freeze([...manifest.toolchains].sort((a, b) => compare(a.id, b.id))
    .map((tool) => Object.freeze({ id: tool.id, version: tool.version, constraint: tool.constraint })));
  // No paths or shell executables as the argv head. Native arguments remain
  // literal strings (not shell-escaped text). A trusted tool may still run scripts.
  const executable = argv[0];
  const interpreters = ["sh", "bash", "zsh", "fish", "dash", "ksh", "cmd", "powershell", "pwsh"];
  if (!idPattern.test(executable) || interpreters.includes(executable) ||
      !prerequisites.some((tool) => tool.id === executable) ||
      argv.length < 1 || argv.length > 16 ||
      argv.some((arg) => typeof arg !== "string" || !arg.length || arg.length > 512 || /[\u0000-\u001f\u007f]/.test(arg)))
    fail("COMMAND_INVALID", "expected a declared native executable and bounded literal argv");
  const copied: CommandArgv = Object.freeze([executable, ...argv.slice(1)] as [string, ...string[]]);
  return Object.freeze({
    schemaVersion: 1,
    language: manifest.id,
    adapterVersion: manifest.version,
    preset: Object.freeze({ id: preset.id, version: preset.version }),
    capabilities: Object.freeze([...(selected.capabilities ?? [])]),
    command,
    argv: copied,
    cwd: ".",
    shell: false,
    timeoutMs: command === "dev" ? null : 120_000,
    prerequisites,
  });
}

// Exact semantic equality for bounded expected JSON; object key order is not
// meaningful, array order is. Always return the trusted re-derived plan.
export function matches(expected: unknown, actual: unknown): boolean {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length || Object.keys(actual).length !== actual.length) return false;
    return expected.every((item: unknown, index) => Object.hasOwn(actual, index) && matches(item, actual[index]));
  }
  if (expected !== null && typeof expected === "object") {
    if (actual === null || typeof actual !== "object" || Array.isArray(actual)) return false;
    const a = actual as Record<string, unknown>;
    const e = expected as Record<string, unknown>;
    const keys = Object.keys(e);
    return Object.keys(a).length === keys.length && keys.every((key) => Object.hasOwn(a, key) && matches(e[key], a[key]));
  }
  return actual === expected;
}

/** Re-derive serialized plans against the trusted registry; never execute input argv. */
export function validateNativeCommandPlan(registry: LanguageRegistry, input: unknown): NativeCommandPlan {
  const value = record(input, ["schemaVersion", "language", "adapterVersion", "preset", "capabilities", "command", "argv", "cwd", "shell", "timeoutMs", "prerequisites"]);
  if (value.schemaVersion !== 1) fail("COMMAND_INVALID", "expected command plan schemaVersion 1");
  const preset = record(value.preset, ["id", "version"]);
  const expected = resolveNativeCommandPlan(registry, { language: value.language, adapterVersion: value.adapterVersion,
    preset: preset.id, capabilities: value.capabilities }, value.command);
  if (!matches(expected, value)) fail("COMMAND_PLAN_MISMATCH", "plan differs from trusted registry");
  return expected;
}
