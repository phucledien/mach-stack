import { closeSync, constants, fstatSync, openSync, readSync } from "node:fs";
import { parseArgs } from "node:util";
import { validateMappings } from "./mapping.mjs";
import { validateRequirementDocument } from "./validate.mjs";

const MAX_BYTES = 256 * 1024;
const utf8 = new TextDecoder("utf-8", { fatal: true });

function readDocument(file, label = "Spec") {
  let fd;
  try {
    fd = openSync(file, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new Error(`${label} must be a regular file`);
    if (stat.size > MAX_BYTES) throw new Error(`${label} exceeds 256 KiB`);
    const data = Buffer.allocUnsafe(MAX_BYTES + 1);
    let bytes = 0;
    while (bytes < data.length) {
      const count = readSync(fd, data, bytes, data.length - bytes, null);
      if (!count) break;
      bytes += count;
    }
    if (bytes > MAX_BYTES) throw new Error(`${label} exceeds 256 KiB`);
    try {
      return JSON.parse(utf8.decode(data.subarray(0, bytes)));
    } catch {
      throw new Error(`${label} must contain valid UTF-8 JSON`);
    }
  } catch (error) {
    if (error.code)
      throw new Error(`Unable to read ${label.toLowerCase()}: ${error.code}`, {
        cause: error,
      });
    throw error;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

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
  const result = withMapping
    ? validateMappings(
        source,
        readDocument(files[0][0], "Mapping"),
        readDocument(files[1][0], "Test catalog"),
        readDocument(files[2][0], "Gate manifest"),
        { complete: values.complete },
      )
    : validateRequirementDocument(source);
  console.log(JSON.stringify(result, null, 2));
  if (result.status === "invalid") process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  console.error(
    "Usage: node packages/mach-spec/src/cli.mjs validate --spec <json> [--mapping <json> --test-catalog <json> --gates <json> [--complete]]",
  );
  process.exitCode = 2;
}
