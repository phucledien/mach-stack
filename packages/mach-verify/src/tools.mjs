import { runGates } from "./runner.mjs";
import { observeToolsCore } from "./tools.ts";
export { isVersionLine, normalizeTools } from "./tools.ts";

export function observeTools(root, plan, signal) {
  return observeToolsCore(root, plan, signal, runGates);
}
