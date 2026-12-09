import { runGates } from "./runner.ts";
import { observeToolsCore } from "../../operations/tools.ts";
import type { GateManifest } from "../../domain/gate-manifest.ts";
import type { Cancellation } from "../../ports/verification.ts";
export { isVersionLine, normalizeTools } from "../../operations/tools.ts";

export function observeTools(root: string, plan: GateManifest, signal?: Cancellation) {
  return observeToolsCore(root, plan, signal, runGates);
}
