import { parseArgs } from "node:util";
import { validateMappings, validateRequirementDocument } from "./index.ts";
import { readDocument } from "./wiring.ts";

try {
  const [command, ...args] = process.argv.slice(2);
  if (command !== "validate") throw new Error("Expected the validate command");
  const { values } = parseArgs({
    args,
    options: {
      spec: { type: "string", multiple: true },
      mapping: { type: "string", multiple: true },
      "test-catalog": { type: "string", multiple: true },
      gates: { type: "string", multiple: true },
      complete: { type: "boolean" },
    },
  });
  if (values.spec?.length !== 1 || !values.spec[0]) {
    throw new Error("Provide exactly one --spec <file>");
  }
  const files = [values.mapping, values["test-catalog"], values.gates];
  const withMapping = files.some((value) => value !== undefined);
  if (
    (withMapping || values.complete) &&
    !files.every((value) => value?.length === 1 && value[0])
  ) {
    throw new Error(
      "Provide one each of --mapping, --test-catalog and --gates",
    );
  }
  const source = readDocument(values.spec[0]);
  const mapping = values.mapping?.[0], catalog = values["test-catalog"]?.[0], gates = values.gates?.[0];
  if (withMapping && (!mapping || !catalog || !gates)) throw new Error("Provide one each of --mapping, --test-catalog and --gates");
  const result = withMapping && mapping && catalog && gates
    ? validateMappings(source, readDocument(mapping, "Mapping"), readDocument(catalog, "Test catalog"), readDocument(gates, "Gate manifest"), { complete: values.complete ?? false })
    : validateRequirementDocument(source);
  console.log(JSON.stringify(result, null, 2));
  if (result.status === "invalid") process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error(
    "Usage: node packages/mach-spec/src/cli.mjs validate --spec <json> [--mapping <json> --test-catalog <json> --gates <json> [--complete]]",
  );
  process.exitCode = 2;
}
