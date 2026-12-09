import * as go from "../../../languages/go/adapter/create.ts";
import goManifest from "../../../languages/go/adapter/manifest.json" with { type: "json" };
import * as typescript from "../../../languages/typescript/adapter/create.ts";
import tsManifest from "../../../languages/typescript/adapter/manifest.json" with { type: "json" };
import { createLanguageRegistry, inspectDoctor } from "@mach-stack/preset-sdk";

// The only built-in planner catalog. Adding a reviewed implementation changes
// this composition root, not the registry or generator algorithms.
export const builtInLanguages = createLanguageRegistry([
  { id: "typescript", manifest: tsManifest, planner: typescript },
  { id: "go", manifest: goManifest, planner: go },
], "typescript");

import { collectTemplateInputs, planProject as plan, writeProject } from "./operations/generate.ts";
import { readTemplate } from "./adapters/node/assets.ts";
import { digest, io } from "./adapters/node/filesystem.ts";
export { validatePaths } from "./index.ts";
export const templateInputs = () => collectTemplateInputs(readTemplate, builtInLanguages);
export function planProject(name: string, preset: string, language?: string): Map<string, string> {
  return plan(name, preset, language, readTemplate, digest, builtInLanguages);
}
export function generateProject(cwd: string, name: string, preset: string, language?: string): string {
  return writeProject(cwd, name, planProject(name, preset, language), io);
}

import { withDoctorProbe } from "./adapters/node/doctor.ts";
export function doctorProject(root: string, selection: unknown) {
  return withDoctorProbe(root, (probe) => inspectDoctor(builtInLanguages, selection, probe));
}
