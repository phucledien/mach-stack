import { resolveNativeCommandPlan } from "./command-plan.ts";
import type { NativeCommandPlan } from "./command-plan.ts";
import type { LanguageRegistry } from "./language-types.ts";

export type DoctorTool = "node" | "bun" | "go";
export type DoctorProbeResult =
  | Readonly<{ status: "observed"; stdout: string }>
  | Readonly<{ status: "missing" | "timed-out" | "probe-error" | "invalid-output" }>;
export type DoctorProbe = (tool: DoctorTool) => DoctorProbeResult;
type Requirement = NativeCommandPlan["prerequisites"][number];
export type DoctorCheck =
  | Readonly<{ requirement: Requirement; status: "ready" | "incompatible"; actual: string }>
  | Readonly<{ requirement: Requirement; status: "missing" | "timed-out" | "probe-error" | "invalid-output" | "unsupported-tool" }>;
export type DoctorReport = Readonly<{
  schemaVersion: 1;
  language: string;
  adapterVersion: string;
  preset: NativeCommandPlan["preset"];
  capabilities: readonly string[];
  status: "ready" | "not-ready";
  checks: readonly DoctorCheck[];
}>;

function knownTool(id: string): id is DoctorTool {
  return id === "node" || id === "bun" || id === "go";
}

// Strict release versions only. Pre-release, noisy and multiline output must not
// silently satisfy a pinned release requirement.
function versionOf(tool: DoctorTool, stdout: unknown): string | undefined {
  if (typeof stdout !== "string" || stdout.length > 256) return undefined;
  const line = stdout.replace(/\r?\n$/, "");
  const version = "(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)";
  const pattern = tool === "go" ? "^go version go(" + version + ") [a-z0-9]+/[a-z0-9]+(?![\\s\\S])" :
    "^" + (tool === "node" ? "v" : "") + "(" + version + ")(?![\\s\\S])";
  const parsed = new RegExp(pattern).exec(line)?.[1];
  return parsed !== undefined && parsed.length <= 32 ? parsed : undefined;
}

function satisfies(actual: string, requirement: Requirement): boolean {
  if (requirement.constraint === "exact") return actual === requirement.version;
  const a = actual.split(".").map((part) => BigInt(part));
  const b = requirement.version.split(".").map((part) => BigInt(part));
  for (let index = 0; index < 3; index++) {
    const left = a[index], right = b[index];
    if (left === undefined || right === undefined) return false;
    if (left !== right) return left > right;
  }
  return true;
}

function inspect(requirement: Requirement, probe: DoctorProbe): DoctorCheck {
  const id = requirement.id;
  if (!knownTool(id)) return { requirement, status: "unsupported-tool" };
  let result: DoctorProbeResult;
  try {
    result = probe(id);
  } catch {
    return { requirement, status: "probe-error" };
  }
  if (result?.status === "observed") {
    const actual = versionOf(id, result.stdout);
    if (actual === undefined) return { requirement, status: "invalid-output" };
    return { requirement, actual, status: satisfies(actual, requirement) ? "ready" : "incompatible" };
  }
  if (result?.status === "missing" || result?.status === "timed-out" || result?.status === "probe-error" || result?.status === "invalid-output")
    return { requirement, status: result.status };
  return { requirement, status: "probe-error" };
}

/** Resolve trusted metadata before probing; callback may only receive reviewed tool IDs. */
export function inspectDoctor(registry: LanguageRegistry, selection: unknown, probe: DoctorProbe): DoctorReport {
  // Build is mandatory in every registered preset, and plans carry the full
  // project-native toolchain requirements, independent of the command.
  const plan = resolveNativeCommandPlan(registry, selection, "build");
  const checks = Object.freeze(plan.prerequisites.map((requirement) => Object.freeze(inspect(requirement, probe))));
  return Object.freeze({
    schemaVersion: 1,
    language: plan.language,
    adapterVersion: plan.adapterVersion,
    preset: plan.preset,
    capabilities: plan.capabilities,
    status: checks.every((check) => check.status === "ready") ? "ready" : "not-ready",
    checks,
  });
}
