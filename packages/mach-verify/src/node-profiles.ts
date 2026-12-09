import { createHash } from "node:crypto";
import { planForCore } from "./profiles.ts";
import type { ProfileSelection } from "./verify-types.ts";

export function planFor(manifest: unknown, selection?: ProfileSelection) {
  return planForCore(manifest, selection, (value) =>
    createHash("sha256").update(JSON.stringify(value)).digest("hex"));
}
