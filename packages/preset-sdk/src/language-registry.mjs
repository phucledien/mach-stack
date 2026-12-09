import {
  AdapterContractError,
  selectAdapterPreset,
  validateAdapterManifest,
} from "./language-adapter.mjs";

const fail = (code, detail) => {
  throw new AdapterContractError(code, detail);
};

function freezeJson(value) {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freezeJson(child);
    Object.freeze(value);
  }
  return value;
}

// Trusted, statically registered implementations only. Metadata is JSON-derived.
// This registry never loads modules, reads files, runs commands or invokes planners.
export function createLanguageRegistry(registrations, defaultLanguage) {
  if (!Array.isArray(registrations) || registrations.length === 0 ||
      registrations.length > 32)
    fail("ADAPTER_INVALID_CATALOG", "expected 1–32 registrations");

  const byId = new Map();
  for (const registration of registrations) {
    if (!registration || typeof registration.id !== "string" ||
        typeof registration.planner?.assets !== "function" ||
        typeof registration.planner?.plan !== "function")
      fail("ADAPTER_INVALID_REGISTRATION", "expected id, manifest and planner functions");
    const { id, manifest, planner } = registration;
    validateAdapterManifest(manifest, id);
    if (byId.has(id))
      fail("ADAPTER_DUPLICATE_LANGUAGE", id);
    byId.set(id, Object.freeze({
      manifest: freezeJson(structuredClone(manifest)),
      planner: Object.freeze({ assets: planner.assets, plan: planner.plan }),
    }));
  }
  if (typeof defaultLanguage !== "string" || !byId.has(defaultLanguage))
    fail("ADAPTER_INVALID_DEFAULT", "default language must be registered");

  const ids = [...byId.keys()].sort();
  const entries = Object.freeze(ids.map((id) => byId.get(id)));

  function resolve({ language = defaultLanguage, preset, capabilities = [], adapterVersion } = {}) {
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
