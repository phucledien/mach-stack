import { AdapterContractError } from "./language-adapter.ts";
import { matches, resolveNativeCommandPlan } from "./command-plan.ts";
import type { NativeCommandPlan } from "./command-plan.ts";
import type { CommandArgv, LanguageRegistry } from "./language-types.ts";

type Identity = Pick<NativeCommandPlan, "language" | "adapterVersion" | "preset" | "capabilities">;

export type RequiredGateRecipe = Readonly<{
  check: string;
  id: string;
  argv: CommandArgv;
}>;

// Only independently reviewed composition code supplies these recipes.
// They must never be loaded from the candidate project's gate configuration.
export type RequiredGatePolicy = Identity & Readonly<{
  gates: readonly RequiredGateRecipe[];
}>;

export type RequiredVerificationGate = Readonly<{
  id: string;
  argv: CommandArgv;
  cwd: ".";
  timeoutMs: 120000;
}>;

export type RequiredVerificationPlan = Identity & Readonly<{
  schemaVersion: 1;
  manifest: Readonly<{ version: 1; gates: readonly RequiredVerificationGate[] }>;
}>;

function fail(message: string): never {
  throw new AdapterContractError("REQUIRED_PLAN_INVALID", message);
}

/** Derive all mandatory gates for an explicitly selected, reviewed combination. */
export function resolveRequiredVerificationPlan(
  registry: LanguageRegistry,
  policies: readonly RequiredGatePolicy[],
  selection: unknown,
): RequiredVerificationPlan {
  const native = resolveNativeCommandPlan(registry, selection, "build");
  const { language, adapterVersion, preset, capabilities } = native;
  const selected = registry.resolve({ language, adapterVersion, preset: preset.id, capabilities });
  const applicable = policies.filter((policy) =>
    policy.language === language && policy.adapterVersion === adapterVersion &&
    matches(preset, policy.preset) && matches(capabilities, policy.capabilities));
  const policy = applicable[0];
  if (applicable.length !== 1 || !policy) fail("expected exactly one reviewed policy for the selection");

  const checks = selected.preset.generatedChecks;
  if (policy.gates.length === 0 || policy.gates.length > 64 ||
      !matches(checks, policy.gates.map((gate) => gate.check)))
    fail("required policy must cover every declared generated check in order");

  const ids = new Set<string>();
  const gates = Object.freeze(policy.gates.map(({ id, argv }): RequiredVerificationGate => {
    const executable = argv[0];
    if (!/^[a-z][a-z0-9-]{0,63}(?![\s\S])/.test(id) || ids.has(id) ||
        !/^[a-z][a-z0-9-]{0,63}(?![\s\S])/.test(executable) ||
        ["sh", "bash", "zsh", "fish", "dash", "ksh", "cmd", "powershell", "pwsh"].includes(executable) ||
        !native.prerequisites.some((tool) => tool.id === executable) ||
        argv.length < 1 || argv.length > 16 ||
        argv.some((arg) => typeof arg !== "string" || arg.length === 0 || arg.length > 512 || /[\u0000-\u001f\u007f]/.test(arg)))
      fail("invalid or duplicate required gate");
    ids.add(id);
    const copied: CommandArgv = Object.freeze([executable, ...argv.slice(1)] as [string, ...string[]]);
    return Object.freeze({ id, argv: copied, cwd: ".", timeoutMs: 120000 });
  }));
  return Object.freeze({
    schemaVersion: 1, language, adapterVersion, preset, capabilities,
    manifest: Object.freeze({ version: 1, gates }),
  });
}

/** Expected selection and policy come from the caller, never the supplied plan. */
export function validateRequiredVerificationPlan(
  registry: LanguageRegistry,
  policies: readonly RequiredGatePolicy[],
  expectedSelection: unknown,
  input: unknown,
): RequiredVerificationPlan {
  const expected = resolveRequiredVerificationPlan(registry, policies, expectedSelection);
  if (!matches(expected, input))
    throw new AdapterContractError("REQUIRED_PLAN_MISMATCH", "plan differs from reviewed requirements");
  return expected;
}
