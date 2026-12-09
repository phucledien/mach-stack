import { runGates } from "./node-runner.ts";
import { observeToolsCore } from "./tools.ts";
import type { GateManifest } from "./gate-manifest.ts";
import type { Cancellation } from "./verify-types.ts";
export { isVersionLine, normalizeTools } from "./tools.ts";

export function observeTools(root: string, plan: GateManifest, signal?: Cancellation) {
  return observeToolsCore(root, plan, signal, runGates);
}
