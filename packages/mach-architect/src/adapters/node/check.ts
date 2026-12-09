import { readFileSync } from "node:fs";
import { createDeclarativeLayerEvaluator } from "./policy-adapter.ts";
import { finding } from "../../domain/architecture-types.ts";
import { evaluateTypeScriptObservation } from "../../domain/architecture-core.ts";
import { observeTypeScript } from "../../../../../languages/typescript/adapter/architect.ts";
export { createDeclarativeLayerEvaluator };
import type { ArchitectureReport, DebtReport } from "../../domain/architecture-types.ts";
export type CheckOptions = { tsconfig?: string | undefined; policy?: string | undefined; collectDebt?: boolean };

function loadLayerPolicy(file: string) {
  let config;
  try {
    config = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`Invalid architecture policy: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }

  return createDeclarativeLayerEvaluator(config);
}


export function checkArchitecture(sourceRoot: string, { tsconfig, policy, collectDebt = false }: CheckOptions = {}): ArchitectureReport | DebtReport {
  const layerPolicy = policy === undefined ? null : loadLayerPolicy(policy);
  if (collectDebt && !layerPolicy) throw new Error("Baseline requires an explicit --policy");
  const { envelope, order } = observeTypeScript(sourceRoot, tsconfig, (unit) => layerPolicy?.isPure(unit), finding);
  return evaluateTypeScriptObservation(envelope, order, layerPolicy, collectDebt);
}
