import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkArchitecture } from "@mach-stack/architect";

const args = process.argv.slice(2);
if (args.length !== 0 && (args.length !== 2 || args[0] !== "--root" || !args[1])) {
  console.error("Usage: check-architecture.mjs [--root <source-directory>]");
  process.exit(2);
}
const root = args.length === 2 ? path.resolve(args[1]) : fileURLToPath(new URL("../src/", import.meta.url));
const result = checkArchitecture(root);
if (result.errors.length) {
  console.error(result.errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`Architecture: ${result.files.length} TypeScript files checked; no forbidden edges or cycles.`);
}
