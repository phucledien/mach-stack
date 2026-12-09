import { readFileSync } from "node:fs";
import type { DebtReport } from "../../domain/architecture-types.ts";
import { applyBaselineCore } from "../../domain/baseline.ts";
export { previewBaseline } from "../../domain/baseline.ts";

export function applyBaseline(report: DebtReport, file: string) {
  let config;
  try {
    config = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`Invalid architecture baseline: ${error instanceof Error ? error.message : String(error)}`);
  }
  return applyBaselineCore(report, config);
}
