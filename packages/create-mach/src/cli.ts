import { builtInLanguages } from "../../preset-sdk/src/built-in-languages.ts";
import { generateProject } from "./generate.ts";

const args = process.argv.slice(2);
const catalog = builtInLanguages.list().map(({ manifest }) => manifest);
const languageIds = catalog.map(({ id }) => id).join("|");
const presetIds = [...new Set(catalog.flatMap(({ presets }) => presets.map(({ id }) => id)))].sort().join("|");
const usage = `Usage: create-mach <name> --preset ${presetIds} [--lang ${languageIds}]`;
if (args.length === 1 && ["--help", "-h"].includes(args[0] ?? "")) {
  console.log(usage);
} else if (
  args[0] === undefined || args[2] === undefined || args[1] !== "--preset" ||
  (args.length !== 3 && (args.length !== 5 || args[3] !== "--lang"))
) {
  console.error(usage);
  process.exitCode = 2;
} else {
  try {
    console.log(generateProject(process.cwd(), args[0], args[2], args[4]));
  } catch (error) {
    console.error(
      error instanceof Error && "code" in error && error.code === "EEXIST"
        ? "Destination or artifact already exists; no files were overwritten."
        : error instanceof Error ? error.message : String(error),
    );
    process.exitCode = 1;
  }
}
