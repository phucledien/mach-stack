import { createHash } from "node:crypto";
import { createLayerEvaluator } from "./policy.ts";

export function createDeclarativeLayerEvaluator(config) {
  return createLayerEvaluator(config, (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex"));
}
