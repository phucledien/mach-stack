import path from "node:path";
import { fileURLToPath } from "node:url";
import policy from "../../../../policies/self/tooling-v1.json" with { type: "json" };
import { checkSelfArchitecture } from "../wiring.ts";

try {
  const root = path.resolve(fileURLToPath(new URL("../../../../", import.meta.url)));
  const result = checkSelfArchitecture(root, policy);
  if (result.errors.length) {
    console.error(result.errors.join("\n"));
    process.exitCode = 1;
  } else console.log(`Mach self-architecture: ${result.files.length} tooling files, ${result.edges.length} dependency edges, no violations.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
}
