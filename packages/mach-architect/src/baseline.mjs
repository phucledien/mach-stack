import { readFileSync } from "node:fs";
import { applyBaselineCore } from "./baseline.ts";
export { previewBaseline } from "./baseline.ts";

export function applyBaseline(report, file) {
  let config;
  try {
    config = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`Invalid architecture baseline: ${error.message}`);
  }
  return applyBaselineCore(report, config);
}
