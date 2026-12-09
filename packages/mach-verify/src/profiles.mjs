import { createHash } from "node:crypto";
import { planForCore } from "./profiles.ts";

export function planFor(manifest, selection) {
  return planForCore(manifest, selection, (value) =>
    createHash("sha256").update(JSON.stringify(value)).digest("hex"));
}
