import { readFileSync } from "node:fs";
import { createDeclarativeLayerEvaluator } from "./policy-adapter.mjs";
import { finding } from "./architecture-types.ts";
import { evaluateArchitecture } from "./architecture-core.ts";
import { observeTypeScript } from "../../../languages/typescript/adapter/architect.mjs";
export { createDeclarativeLayerEvaluator };

function loadLayerPolicy(file) {
  let config;
  try {
    config = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`Invalid architecture policy: ${error.message}`, { cause: error });
  }

  return createDeclarativeLayerEvaluator(config);
}


export function checkArchitecture(sourceRoot, { tsconfig, policy, collectDebt = false } = {}) {
  const layerPolicy = policy === undefined ? null : loadLayerPolicy(policy);
  if (collectDebt && !layerPolicy) throw new Error("Baseline requires an explicit --policy");
  const { records, graph } = observeTypeScript(sourceRoot, tsconfig, (unit) => layerPolicy?.isPure(unit), finding);
  return evaluateArchitecture(records, graph, layerPolicy, collectDebt);
}
