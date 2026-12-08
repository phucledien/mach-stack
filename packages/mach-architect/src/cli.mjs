import { parseArgs } from "node:util";
import { checkArchitecture } from "./check.mjs";
import { explainDiagnostic } from "./diagnostics.mjs";
import { formatGraph } from "./graph.mjs";

const usage = [
  "Usage: mach architect check --root <source-directory> [--tsconfig <path>] [--policy <path>] [--format json|text]",
  "       mach architect graph --root <source-directory> [--tsconfig <path>] [--policy <path>] [--format json|mermaid|dot]",
  "       mach architect explain <diagnostic-code> [--format json|text]",
].join("\n");

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      root: { type: "string" },
      format: { type: "string" },
      tsconfig: { type: "string" },
      policy: { type: "string" },
    },
  });
  const [command, code] = positionals;
  const format = values.format ?? (command === "graph" ? "json" : "text");
  if (command === "explain") {
    if (
      positionals.length !== 2 ||
      values.root !== undefined ||
      values.tsconfig !== undefined ||
      values.policy !== undefined ||
      !["text", "json"].includes(format)
    )
      throw new Error("Invalid arguments");
    const result = explainDiagnostic(code);
    if (!result) throw new Error("Unknown diagnostic code: " + code);
    if (format === "json") console.log(JSON.stringify(result, null, 2));
    else
      console.log(
        `${result.code}: ${result.title}\nPolicy: ${result.policy}\nRemediation: ${result.hint}`,
      );
  } else {
    const formats = {
      check: ["text", "json"],
      graph: ["json", "mermaid", "dot"],
    };
    if (
      positionals.length !== 1 ||
      !values.root ||
      !Object.hasOwn(formats, command) ||
      !formats[command].includes(format)
    )
      throw new Error("Invalid arguments");
    const result = checkArchitecture(values.root, {
      tsconfig: values.tsconfig,
      policy: values.policy,
    });
    if (command === "graph") {
      console.log(formatGraph(result, format));
      if (result.errors.length) console.error(result.errors.join("\n"));
    } else if (format === "json") console.log(JSON.stringify(result, null, 2));
    else if (result.errors.length) console.error(result.errors.join("\n"));
    else
      console.log(
        `Architecture: ${result.files.length} TypeScript files checked; no forbidden edges or cycles.`,
      );
    if (result.errors.length) process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  console.error(usage);
  process.exitCode = 2;
}
