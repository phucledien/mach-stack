import { doctorProject } from "../wiring.ts";

try {
  const args = process.argv.slice(2);
  const values = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i], value = args[i + 1];
    if (key === undefined || value === undefined || value.startsWith("--") ||
        !["--root", "--preset", "--lang", "--adapter-version"].includes(key) || values.has(key))
      throw new Error("Invalid or duplicate doctor option");
    values.set(key, value);
  }
  const root = values.get("--root"), preset = values.get("--preset");
  if (root === undefined || preset === undefined) throw new Error("Expected explicit --root and --preset");
  const language = values.get("--lang"), adapterVersion = values.get("--adapter-version");
  const report = doctorProject(root, { preset,
    ...(language === undefined ? {} : { language }),
    ...(adapterVersion === undefined ? {} : { adapterVersion }),
  });
  console.log(JSON.stringify(report, null, 2));
  if (report.status !== "ready") process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error("Usage: node packages/create-mach/src/entrypoints/doctor.ts --root <project> --preset <preset> [--lang <language>] [--adapter-version <version>]");
  process.exitCode = 2;
}
