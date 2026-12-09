import { parseArgs } from "node:util";
import { applyBaseline, previewBaseline } from "./node-baseline.ts";
import { checkArchitecture } from "./check.ts";
import { explainDiagnostic } from "./diagnostics.ts";
import { formatGraph } from "./node-graph.ts";
import type { ArchitectureReport, Diagnostic } from "./architecture-types.ts";

const usage = [
  "Usage: mach architect check --root <source-directory> [--tsconfig <path>] [--policy <path>] [--baseline <path>] [--format json|text]",
  "       mach architect graph --root <source-directory> [--tsconfig <path>] [--policy <path>] [--format json|mermaid|dot]",
  "       mach architect baseline --root <source-directory> --policy <path> [--tsconfig <path>]",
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
      baseline: { type: "string" },
    },
  });
  const [command, code] = positionals;
  const format =
    values.format ??
    (command === "graph" || command === "baseline" ? "json" : "text");
  if (command === "explain") {
    if (
      positionals.length !== 2 ||
      values.root !== undefined ||
      values.tsconfig !== undefined ||
      values.policy !== undefined ||
      values.baseline !== undefined ||
      !["text", "json"].includes(format)
    )
      throw new Error("Invalid arguments");
    const result = explainDiagnostic(code ?? "");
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
      baseline: ["json"],
    };
    if (
      positionals.length !== 1 ||
      !values.root ||
      (command !== "check" && command !== "graph" && command !== "baseline") ||
      !formats[command].includes(format) ||
      (values.baseline !== undefined && command !== "check")
    )
      throw new Error("Invalid arguments");
    const collectDebt = command === "baseline" || values.baseline !== undefined;
    const scan = checkArchitecture(values.root, {
      tsconfig: values.tsconfig,
      policy: values.policy,
      collectDebt,
    });
    if (collectDebt && !("debt" in scan)) throw new Error("Missing reviewed debt observations");
    const result: ArchitectureReport & { baselined?: Diagnostic[] } = values.baseline === undefined ? scan : ("debt" in scan ? applyBaseline(scan, values.baseline) : (() => { throw new Error("Missing reviewed debt observations"); })());
    if (command === "baseline") {
      if (!("debt" in scan)) throw new Error("Missing reviewed debt observations");
      console.log(JSON.stringify(previewBaseline(scan), null, 2));
      const unsuppressed = scan.diagnostics.filter(
        ({ code }) => code !== "ARCH-001",
      );
      for (const message of new Set(unsuppressed.map(({ message }) => message)))
        console.error(message);
      if (unsuppressed.length) process.exitCode = 1;
    } else if (command === "graph") {
      console.log(formatGraph(result, format));
      if (result.errors.length) console.error(result.errors.join("\n"));
    } else if (format === "json") console.log(JSON.stringify(result, null, 2));
    else if (result.errors.length) console.error(result.errors.join("\n"));
    else if (result.baselined?.length)
      console.log(
        `Architecture: ${result.files.length} TypeScript files checked; ${result.baselined.length} reviewed occurrence(s), no new violations.`,
      );
    else
      console.log(
        `Architecture: ${result.files.length} TypeScript files checked; no forbidden edges or cycles.`,
      );
    if (command !== "baseline" && result.errors.length) process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error(usage);
  process.exitCode = 2;
}
