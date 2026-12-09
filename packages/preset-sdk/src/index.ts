// Pure preset and language-registry API. No concrete planner or native I/O imports.
export { ManifestError, parseManifest, parseRef } from "./domain/manifest.ts";
export type { Manifest, PresetRef, PresetKind } from "./domain/manifest.ts";
export { resolvePresets } from "./domain/resolve.ts";
export { composePresets } from "./domain/compose.ts";
export type { Artifact, PresetCheck, Toolchain, PresetContribution, ComposedPreset } from "./domain/compose.ts";
export { AdapterContractError, validateAdapterManifest, selectAdapterPreset } from "./domain/language-adapter.ts";
export { createLanguageRegistry } from "./domain/language-registry.ts";
export type { NativeCommand, CommandArgv, NativeCommands, AdapterPreset, AdapterManifest, TemplateReader, PathValidator, ProjectPlan, LanguagePlanner, AdapterRegistration, RegisteredAdapter, AdapterSelection, ResolvedAdapter, LanguageRegistry } from "./domain/language-types.ts";
export { resolveNativeCommandPlan, validateNativeCommandPlan } from "./domain/command-plan.ts";
export type { NativeCommandPlan } from "./domain/command-plan.ts";
export { inspectDoctor } from "./domain/doctor.ts";
export type { DoctorTool, DoctorProbeResult, DoctorProbe, DoctorCheck, DoctorReport } from "./domain/doctor.ts";
export { resolveRequiredVerificationPlan, validateRequiredVerificationPlan } from "./domain/required-plan.ts";
export type { RequiredGateRecipe, RequiredGatePolicy, RequiredVerificationGate, RequiredVerificationPlan } from "./domain/required-plan.ts";
