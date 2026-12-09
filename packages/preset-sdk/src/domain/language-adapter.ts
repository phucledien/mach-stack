import { Ajv } from "ajv";
import type { AdapterManifest, AdapterPreset, NativeCommand } from "./language-types.ts";
import schema from "../../../../protocols/language-adapter.schema.json" with { type: "json" };

const validate = new Ajv({ strict: true, ownProperties: true }).compile<AdapterManifest>(schema);

export class AdapterContractError extends Error {
  readonly code: string;

  constructor(code: string, detail: string) {
    super(`${code}: ${detail}`);
    this.name = "AdapterContractError";
    this.code = code;
  }
}

function fail(code: string, detail: string): never {
  throw new AdapterContractError(code, detail);
}

function uniqueIds(entries: readonly Readonly<{ id: string }>[], label: string): Set<string> {
  const seen = new Set<string>();
  for (const { id } of entries) {
    if (seen.has(id)) fail("ADAPTER_DUPLICATE_ID", `${label}: ${id}`);
    seen.add(id);
  }
  return seen;
}

// Inputs are bounded, JSON-derived built-in metadata, not arbitrary JS objects.
// No filesystem, process, network, or plugin loading occurs here.
export function validateAdapterManifest(manifest: unknown, expectedLanguage?: string): AdapterManifest {
  if (!validate(manifest))
    fail("ADAPTER_INVALID", "does not conform to language-adapter schema v1");
  if (expectedLanguage !== undefined && manifest.id !== expectedLanguage)
    fail("ADAPTER_ID_MISMATCH", expectedLanguage);
  const tools = uniqueIds(manifest.toolchains, "toolchain");
  uniqueIds(manifest.presets, "preset");
  for (const preset of manifest.presets) {
    const names: readonly NativeCommand[] = ["setup", "dev", "build", "fmt", "lint", "test"];
    for (const name of names) {
      const argv = preset.commands[name];
      if (argv && !tools.has(argv[0]))
        fail("ADAPTER_UNKNOWN_TOOL", `${preset.id}/${name}: ${argv[0]}`);
    }
  }
  return manifest;
}

// A declaration is not permission to execute a command or waive a required gate.
export function selectAdapterPreset(manifest: unknown, language: string, presetId: unknown, capabilities: readonly string[] = []): AdapterPreset {
  const validated = validateAdapterManifest(manifest, language);
  const preset = validated.presets.find(({ id }) => id === presetId);
  if (!preset)
    fail("ADAPTER_UNSUPPORTED_PRESET", String(presetId));
  if (!Array.isArray(capabilities) || capabilities.length > 32 ||
      capabilities.some((id) => typeof id !== "string") ||
      new Set(capabilities).size !== capabilities.length)
    fail("ADAPTER_INVALID_SELECTION", "expected distinct capability IDs");
  for (const id of capabilities) {
    if (!preset.capabilities.includes(id))
      fail("ADAPTER_UNSUPPORTED_CAPABILITY", id);
  }
  return preset;
}
