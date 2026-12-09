import { createHash } from "node:crypto";
import { createLayerEvaluator } from "../../domain/policy.ts";

export function createDeclarativeLayerEvaluator(config: unknown) {
  return createLayerEvaluator(config, (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex"));
}
