import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { checkReceipt, issueReceipt } from "./receipt.mjs";
import { runGates } from "./runner.mjs";

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

try {
  const { values } = parseArgs({
    options: {
      root: { type: "string" },
      gates: { type: "string" },
      "expected-head": { type: "string" },
      "check-receipt": { type: "string" },
    },
  });
  const head = values["expected-head"];
  const file = values["check-receipt"];
  if (!values.root || !values.gates || (file !== undefined && !head)) {
    throw new Error(
      "Expected --root and --gates; --check-receipt also requires --expected-head",
    );
  }
  const manifest = readJson(values.gates);
  const result =
    file !== undefined
      ? checkReceipt(values.root, manifest, head, readJson(file))
      : head !== undefined
        ? await issueReceipt(values.root, manifest, head)
        : await runGates(values.root, manifest);
  console.log(JSON.stringify(result, null, 2));
  if ((result.report ?? result).status === "failed") process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  console.error(
    "Usage: node packages/mach-verify/src/cli.mjs --root <project-directory> --gates <trusted-json-file> [--expected-head <full-commit> [--check-receipt <json-file>]]",
  );
  process.exitCode = 2;
}
