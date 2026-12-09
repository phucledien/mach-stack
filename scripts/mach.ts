// Checkout-level composition entrypoint. Core decisions and native gate
// execution remain in their existing packages; no project config discovery.
import { readFileSync } from "node:fs";
import { generateProject, doctorProject, builtInLanguages, requiredVerificationPlan } from "@mach-stack/create-mach/node";
import { resolveNativeCommandPlan } from "@mach-stack/preset-sdk";
import { runGates, issueReceipt, checkReceipt } from "@mach-stack/verify/node";

const usage = [
  "Usage: mach create <name> --preset <preset> [--lang <language>]",
  "       mach doctor|setup|build|fmt|lint|test|verify --root <dir> --lang <language> --preset <preset> [--adapter-version <version>]",
  "       mach verify ... [--expected-head <commit> [--check-receipt <json>]]",
  "Checkout-local CLI; execute only projects and toolchains you trust.",
].join("\n");

function options(args: readonly string[], allowed: readonly string[]): Map<string, string> {
  const result = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index], value = args[index + 1];
    if (!key || !value || value.startsWith("--") || !allowed.includes(key) || result.has(key))
      throw new Error("Invalid, unknown or duplicate option");
    result.set(key, value);
  }
  return result;
}

function requireOption(values: ReadonlyMap<string, string>, key: string): string {
  const value = values.get(key);
  if (!value) throw new Error("Expected explicit " + key);
  return value;
}

function print(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

async function main(args: readonly string[]): Promise<number> {
  const [command, ...rest] = args;
  if (args.length === 1 && (command === "--help" || command === "-h")) {
    console.log(usage);
    return 0;
  }
  if (command === "create") {
    const [name, ...flags] = rest;
    if (!name || name.startsWith("-")) throw new Error("Expected a project name");
    const values = options(flags, ["--preset", "--lang"]);
    const preset = requireOption(values, "--preset");
    const language = values.get("--lang");
    // Existing Create preserves destination ownership and standalone output.
    console.log(generateProject(process.cwd(), name, preset, language));
    return 0;
  }
  if (command !== "doctor" && command !== "verify" && command !== "setup" &&
      command !== "build" && command !== "fmt" && command !== "lint" && command !== "test")
    throw new Error("Unsupported Mach command");

  const allowed = ["--root", "--lang", "--preset", "--adapter-version"];
  const values = options(rest, command === "verify" ? [...allowed, "--expected-head", "--check-receipt"] : allowed);
  const root = requireOption(values, "--root");
  const language = requireOption(values, "--lang");
  const preset = requireOption(values, "--preset");
  const adapterVersion = values.get("--adapter-version");
  const selection = { language, preset, ...(adapterVersion === undefined ? {} : { adapterVersion }) };
  if (command === "doctor") {
    const report = doctorProject(root, selection);
    print(report);
    return report.status === "ready" ? 0 : 1;
  }

  const head = values.get("--expected-head");
  const receiptFile = values.get("--check-receipt");
  if (receiptFile !== undefined && head === undefined) throw new Error("--check-receipt requires --expected-head");

  const controller = new AbortController();
  const cancel = () => controller.abort();
  process.on("SIGINT", cancel);
  process.on("SIGTERM", cancel);
  try {
    const runOptions = { signal: controller.signal };
    if (command === "verify") {
      // Always resolve mandatory commands from the reviewed selection. No
      // --gates/profile/local-scope escape hatch in this execution path.
      const plan = requiredVerificationPlan(selection);
      if (receiptFile !== undefined && head !== undefined) {
        const candidate: unknown = JSON.parse(readFileSync(receiptFile, "utf8"));
        print(checkReceipt(root, plan.manifest, head, candidate));
        return 0;
      }
      if (head !== undefined) {
        const receipt = await issueReceipt(root, plan.manifest, head, undefined, runOptions);
        print(receipt);
        return receipt.report.status === "passed" ? 0 : 1;
      }
      const report = await runGates(root, plan.manifest, runOptions);
      print(report);
      return report.status === "passed" ? 0 : 1;
    }

    const plan = resolveNativeCommandPlan(builtInLanguages, selection, command);
    if (plan.timeoutMs === null) throw new Error("Long-running commands require a separate execution mode");
    const report = await runGates(root, { version: 1, gates: [{
      id: "native-" + plan.command, argv: plan.argv, cwd: plan.cwd, timeoutMs: plan.timeoutMs,
    }] }, runOptions);
    print(report);
    return report.status === "passed" ? 0 : 1;
  } finally {
    process.off("SIGINT", cancel);
    process.off("SIGTERM", cancel);
  }
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error(usage);
  process.exitCode = 2;
}
