import { parseArgs } from "node:util";
import { checkGoArchitecture } from "../../../../languages/go/adapter/architect.ts";

try {
  const { values } = parseArgs({
    options: { root: { type: "string" }, policy: { type: "string" } },
  });
  if (!values.root || !values.policy)
    throw new Error("Expected both --root and --policy");
  const result = checkGoArchitecture(values.root, values.policy);
  console.log(JSON.stringify(result, null, 2));
  if (result.diagnostics.length) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error(
    "Usage: node packages/mach-architect/src/go-cli.mjs --root <go-module> --policy <json-path>",
  );
  process.exitCode = 2;
}
