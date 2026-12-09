import type { PresetRef } from "./manifest.ts";

export type NativeCommand = "setup" | "dev" | "build" | "fmt" | "lint" | "test";
export type CommandArgv = readonly [string, ...string[]];
export type NativeCommands = Readonly<
  Partial<Record<NativeCommand, CommandArgv>> & Record<"build" | "test", CommandArgv>
>;

export type AdapterPreset = Readonly<{
  id: string;
  version: string;
  capabilities: readonly string[];
  commands: NativeCommands;
  generatedChecks: readonly string[];
}>;

export type AdapterManifest = Readonly<{
  schemaVersion: 1;
  id: string;
  version: string;
  toolchains: readonly Readonly<{
    id: string;
    constraint: "exact" | "minimum";
    version: string;
  }>[];
  architecture: Readonly<{
    observer: "source-ast" | "local-package-graph";
    generatedCheck: boolean;
  }>;
  presets: readonly AdapterPreset[];
}>;

export type TemplateReader = (relativePath: string) => string;
export type PathValidator = (paths: readonly string[]) => void;
export type ProjectPlan = {
  files: Map<string, string>;
  presets: readonly PresetRef[];
  lockFields?: Readonly<{ language: string }>;
};

// Planner functions are trusted, statically registered and do not own filesystem writes.
export type LanguagePlanner = Readonly<{
  assets: (readTemplate: TemplateReader) => readonly string[];
  plan: (name: string, preset: string, validatePaths: PathValidator, readTemplate: TemplateReader) => ProjectPlan;
}>;

export type AdapterRegistration = Readonly<{
  id: string;
  manifest: unknown;
  planner: LanguagePlanner;
}>;

export type RegisteredAdapter = Readonly<{
  manifest: AdapterManifest;
  planner: LanguagePlanner;
}>;

export type AdapterSelection = Readonly<{
  language?: string;
  preset: string;
  capabilities?: readonly string[];
  adapterVersion?: string;
}>;

export type ResolvedAdapter = RegisteredAdapter & Readonly<{ preset: AdapterPreset }>;
export type LanguageRegistry = Readonly<{
  defaultLanguage: string;
  list: () => readonly RegisteredAdapter[];
  resolve: (selection: AdapterSelection) => ResolvedAdapter;
}>;
