import type { AdapterManifest, AdapterSelection, LanguagePlanner, ResolvedAdapter } from "../../packages/preset-sdk/src/language-types.ts";

// Compile-only negative controls. This function is never executed.
export function typeContractFixture(manifest: AdapterManifest, adapter: ResolvedAdapter, planner: LanguagePlanner): void {
  // @ts-expect-error metadata cannot be mutated by a typed consumer
  manifest.version = "2.0.0";
  // @ts-expect-error command argv is readonly
  adapter.preset.commands.build.push("changed");
  // @ts-expect-error version selection is a string
  const badSelection: AdapterSelection = { preset: "backend", adapterVersion: 1 };
  // @ts-expect-error planner must return a typed file map and preset references
  const badPlanner: LanguagePlanner = { assets: () => [], plan: () => ({ files: {}, presets: [] }) };
  // @ts-expect-error no empty command argv
  const emptyArgv: typeof adapter.preset.commands.build = [];
  void [planner, badSelection, badPlanner, emptyArgv];
}
