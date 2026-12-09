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

import { resolveRequiredVerificationPlan, validateRequiredVerificationPlan } from "@mach-stack/preset-sdk";
import type { RequiredGatePolicy } from "@mach-stack/preset-sdk";

// Exact reviewed combinations, independent of the generated project's files.
// New adapter/preset versions or capability sets require a reviewed recipe.
const requiredGatePolicies: readonly RequiredGatePolicy[] = [
  {
    language: "typescript", adapterVersion: "0.1.0",
    preset: { id: "backend", version: "1.0.0" }, capabilities: [],
    gates: [
      { check: "architecture", id: "architecture", argv: ["bun", "run", "architecture"] },
      { check: "lint", id: "lint", argv: ["bun", "run", "lint"] },
      { check: "typecheck:tsc", id: "typecheck-tsc", argv: ["bun", "run", "typecheck:tsc"] },
      { check: "test", id: "test", argv: ["bun", "run", "test"] },
      { check: "test:node", id: "test-node", argv: ["bun", "run", "test:node"] },
    ],
  },
  {
    language: "go", adapterVersion: "0.1.0",
    preset: { id: "backend", version: "1.0.0" }, capabilities: [],
    gates: [
      { check: "go-build", id: "go-build", argv: ["go", "build", "-buildvcs=false", "./..."] },
      { check: "go-test", id: "go-test", argv: ["go", "test", "-buildvcs=false", "./..."] },
    ],
  },
];

export function requiredVerificationPlan(selection: unknown) {
  return resolveRequiredVerificationPlan(builtInLanguages, requiredGatePolicies, selection);
}

export function checkRequiredVerificationPlan(expectedSelection: unknown, input: unknown) {
  return validateRequiredVerificationPlan(builtInLanguages, requiredGatePolicies, expectedSelection, input);
}
