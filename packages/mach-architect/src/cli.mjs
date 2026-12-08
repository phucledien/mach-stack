import { checkArchitecture } from "./check.mjs";
const [verb, rootFlag, root, formatFlag, format] = process.argv.slice(2);
if (verb !== "check" || rootFlag !== "--root" || !root ||
  ![3,5].includes(process.argv.length - 2) ||
  (formatFlag !== undefined && (formatFlag !== "--format" || !["text","json"].includes(format)))) {
  console.error("Usage: mach architect check --root <source-directory> [--format json|text]");
  process.exitCode = 2;
} else {
  try {
    const result = checkArchitecture(root);
    if (format === "json") console.log(JSON.stringify(result, null, 2));
    else if (result.errors.length) console.error(result.errors.join("\n"));
    else console.log(`Architecture: ${result.files.length} TypeScript files checked; no forbidden edges or cycles.`);
    if (result.errors.length) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
