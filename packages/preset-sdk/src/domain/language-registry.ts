import {
  AdapterContractError,
  selectAdapterPreset,
  validateAdapterManifest,
} from "./language-adapter.ts";

import type { AdapterRegistration, AdapterSelection, LanguageRegistry, RegisteredAdapter, ResolvedAdapter } from "./language-types.ts";

function fail(code: string, detail: string): never {
  throw new AdapterContractError(code, detail);
}

function freezeJson<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value as Record<string, unknown>)) freezeJson(child);
    Object.freeze(value);
  }
  return value;
}

// Trusted, statically registered implementations only. Metadata is JSON-derived.
// This registry never loads modules, reads files, runs commands or invokes planners.
export function createLanguageRegistry(registrations: readonly AdapterRegistration[], defaultLanguage: string): LanguageRegistry {
  if (!Array.isArray(registrations) || registrations.length === 0 ||
      registrations.length > 32)
    fail("ADAPTER_INVALID_CATALOG", "expected 1–32 registrations");

  const byId = new Map<string, RegisteredAdapter>();
  const catalog: readonly AdapterRegistration[] = registrations;
  for (const registration of catalog) {
    if (!registration || typeof registration.id !== "string" ||
        typeof registration.planner?.assets !== "function" ||
        typeof registration.planner?.plan !== "function")
      fail("ADAPTER_INVALID_REGISTRATION", "expected id, manifest and planner functions");
    const { id, manifest, planner } = registration;
    const validated = validateAdapterManifest(manifest, id);
    if (byId.has(id))
      fail("ADAPTER_DUPLICATE_LANGUAGE", id);
    byId.set(id, Object.freeze({
      manifest: freezeJson(validateAdapterManifest(JSON.parse(JSON.stringify(validated)), id)),
      planner: Object.freeze({ assets: planner.assets, plan: planner.plan }),
    }));
  }
  if (typeof defaultLanguage !== "string" || !byId.has(defaultLanguage))
    fail("ADAPTER_INVALID_DEFAULT", "default language must be registered");

  const sorted = [...byId.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  const ids = sorted.map(([id]) => id);
  const entries = Object.freeze(sorted.map(([, adapter]) => adapter));

  function resolve({ language = defaultLanguage, preset, capabilities = [], adapterVersion }: AdapterSelection): ResolvedAdapter {
    const adapter = byId.get(language);
    if (!adapter)
      fail("ADAPTER_UNSUPPORTED_LANGUAGE", `Unsupported language; use ${ids.join(" or ")}`);
    if (adapterVersion !== undefined && adapterVersion !== adapter.manifest.version)
      fail("ADAPTER_VERSION_MISMATCH", adapter.manifest.id);
    const selected = selectAdapterPreset(adapter.manifest, language, preset, capabilities);
    return Object.freeze({ ...adapter, preset: selected });
  }

  return Object.freeze({
    defaultLanguage,
    list: () => entries,
    resolve,
  });
}
