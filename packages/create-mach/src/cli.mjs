import { generateProject } from "./generate.mjs";

const args = process.argv.slice(2);
const usage =
  "Usage: create-mach <name> --preset backend [--lang typescript|go]";
if (args.length === 1 && ["--help", "-h"].includes(args[0])) {
  console.log(usage);
} else if (
  args[1] !== "--preset" ||
  (args.length !== 3 && (args.length !== 5 || args[3] !== "--lang"))
) {
  console.error(usage);
  process.exitCode = 2;
} else {
  try {
    console.log(generateProject(process.cwd(), args[0], args[2], args[4]));
  } catch (error) {
    console.error(
      error.code === "EEXIST"
        ? "Destination or artifact already exists; no files were overwritten."
        : error.message,
    );
    process.exitCode = 1;
  }
}
