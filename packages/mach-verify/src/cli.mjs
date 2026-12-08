import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { runGates } from "./runner.mjs";

try {
  const { values } = parseArgs({
    options: { root: { type: "string" }, gates: { type: "string" } },
  });
  if (!values.root || !values.gates)
    throw new Error("Expected --root and --gates");
  const report = await runGates(
    values.root,
    JSON.parse(readFileSync(values.gates, "utf8")),
  );
  console.log(JSON.stringify(report, null, 2));
  if (report.status !== "passed") process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  console.error(
    "Usage: node packages/mach-verify/src/cli.mjs --root <project-directory> --gates <trusted-json-file>",
  );
  process.exitCode = 2;
}
