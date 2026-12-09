import { normalizeEvidencePaths } from "./artifacts.ts";
import { planForCore } from "./profiles.ts";
import { isVersionLine, normalizeTools, observeToolsCore } from "./tools.ts";
import type { GateManifest } from "./gate-manifest.ts";
import type { Digest, EvidenceKind, FileEvidence, ProfileEvidence, ProfileSelection, RunGates, RunOptions, RunReport, ToolVersion } from "./verify-types.ts";

const RECEIPT_KIND = "mach-verify-receipt";
const FULL_COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
export type ReceiptOptions = RunOptions & Readonly<{ artifacts?: unknown; inputs?: unknown; tools?: unknown }>;
export type ReceiptIO = Readonly<{
  git: (root: string, ...args: string[]) => string;
  realpath: (root: string) => string;
  digest: Digest;
  capture: (root: string, paths: string[], kind: EvidenceKind) => FileEvidence[];
  runGates: RunGates;
}>;
export type Receipt = {
  kind: typeof RECEIPT_KIND; version: 1; head: string; profile?: ProfileEvidence;
  manifestDigest: string; reportDigest: string; report: RunReport;
  artifacts?: FileEvidence[]; inputs?: FileEvidence[];
  tools?: { planDigest: string; versions: ToolVersion[] };
};
export type VerifiedReceipt = {
  kind: typeof RECEIPT_KIND; version: 1; status: "verified"; head: string; gateCount: number;
  artifactCount?: number; inputCount?: number; toolCount?: number; profile?: ProfileEvidence;
};

function cleanHead(root: string, expectedHead: string, io: ReceiptIO): string {
  if (typeof expectedHead !== "string" || !FULL_COMMIT.test(expectedHead)) {
    throw new Error("Expected a full lowercase Git commit ID");
  }
  const anchor = io.realpath(root);
  if (
    io.realpath(
      io.git(anchor, "rev-parse", "--show-toplevel").replace(/\r?\n$/, ""),
    ) !== anchor
  ) {
    throw new Error("Receipt root must be the Git worktree root");
  }
  const head = () =>
    io.git(anchor, "rev-parse", "--verify", "HEAD^{commit}").trim();
  if (head() !== expectedHead)
    throw new Error("Git HEAD does not match --expected-head");

  const indexFlags = io.git(anchor, "ls-files", "-v", "-z")
    .split("\0")
    .filter(Boolean);
  if (indexFlags.some((record) => /^[a-zS] /.test(record))) {
    throw new Error(
      "Receipt mode does not support assume-unchanged or skip-worktree files",
    );
  }
  const index = io.git(anchor, "ls-files", "--stage", "-z").split("\0");
  if (index.some((record) => record.startsWith("160000 "))) {
    throw new Error("Receipt mode does not support submodules");
  }
  if (
    io.git(
      anchor,
      "status",
      "--porcelain=v1",
      "-z",
      "--untracked-files=all",
      "--ignore-submodules=none",
    )
  ) {
    throw new Error("Receipt requires a clean Git worktree and index");
  }
  if (head() !== expectedHead)
    throw new Error("Git HEAD changed during receipt snapshot");
  return anchor;
}


function fields(value: unknown, expected: readonly string[]): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}
function captured(stream: unknown): boolean {
  return fields(stream, ["text", "truncated"]) && typeof stream.text === "string" &&
    stream.text.length <= 65536 && typeof stream.truncated === "boolean";
}

function evidencePaths(options: ReceiptOptions | undefined) {
  const artifacts = normalizeEvidencePaths(options?.artifacts, "artifact");
  const inputs = normalizeEvidencePaths(options?.inputs, "input");
  const outputPaths = new Set(artifacts?.map((file) => file.toLowerCase()));
  if (inputs?.some((file) => outputPaths.has(file.toLowerCase())))
    throw new Error("Input and artifact paths must not overlap");
  return { artifacts, inputs };
}

function verifyFileEvidence(anchor: string, paths: string[], saved: unknown, kind: EvidenceKind, io: ReceiptIO): void {
  if (!Array.isArray(saved) || saved.length !== paths.length)
    throw new Error(`Receipt ${kind} selection or record is invalid`);
  const records: FileEvidence[] = [];
  for (const [i, file] of paths.entries()) {
    const entry: unknown = saved[i];
    if (!fields(entry, ["path", "bytes", "sha256"]) || entry.path !== file ||
      typeof entry.bytes !== "number" || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 ||
      typeof entry.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(entry.sha256))
      throw new Error(`Receipt ${kind} selection or record is invalid`);
    records.push({ path: file, bytes: entry.bytes, sha256: entry.sha256 });
  }
  for (const [i, actual] of io.capture(anchor, paths, kind).entries()) {
    const expected = records[i];
    if (!expected || actual.bytes !== expected.bytes || actual.sha256 !== expected.sha256)
      throw new Error(`Receipt ${kind} bytes changed: ${actual.path}`);
  }
}

function confirmToolVersions(actual: ToolVersion[], saved: ToolVersion[]): void {
  for (const [i, { id, version }] of actual.entries()) {
    if (version !== saved[i]?.version)
      throw new Error(`Receipt tool version changed: ${id}`);
  }
}

export async function issueReceiptCore(root: string, manifest: unknown, expectedHead: string,
  selection: ProfileSelection | undefined, options: ReceiptOptions | undefined, io: ReceiptIO): Promise<Receipt> {
  const { manifest: effective, profile } = planForCore(manifest, selection, io.digest);
  const { artifacts: outputs, inputs: sources } = evidencePaths(options);
  const anchor = cleanHead(root, expectedHead, io);
  const toolPlan = normalizeTools(options?.tools);
  const inputs = sources && io.capture(anchor, sources, "input");
  const signal = options?.signal;
  const versions = toolPlan && (await observeToolsCore(anchor, toolPlan, signal, io.runGates));
  if (toolPlan) cleanHead(anchor, expectedHead, io);
  const report = await io.runGates(anchor, effective, options);
  const passing = report.status === "passed";
  if (passing && toolPlan) {
    if (!versions) throw new Error("Missing tool observations");
    confirmToolVersions(await observeToolsCore(anchor, toolPlan, signal, io.runGates), versions);
  }
  const artifacts = outputs && (passing ? io.capture(anchor, outputs, "artifact") : []);
  if (passing && sources) verifyFileEvidence(anchor, sources, inputs, "input", io);
  cleanHead(anchor, expectedHead, io);
  return {
    kind: RECEIPT_KIND, version: 1, head: expectedHead, ...(profile ? { profile } : {}),
    manifestDigest: io.digest(effective), reportDigest: io.digest(report),
    ...(artifacts ? { artifacts } : {}), ...(inputs ? { inputs } : {}),
    ...(toolPlan && versions ? { tools: { planDigest: io.digest(toolPlan), versions } } : {}),
    report,
  };
}

type PreparedReceipt = { anchor: string; versions?: ToolVersion[]; finish: () => VerifiedReceipt };

function prepareReceiptCheck(root: string, manifest: unknown, expectedHead: string, candidate: unknown,
  selection: ProfileSelection | undefined, options: ReceiptOptions | undefined, io: ReceiptIO,
  toolPlan?: GateManifest): PreparedReceipt {
  const { manifest: expected, profile } = planForCore(manifest, selection, io.digest);
  const { artifacts: outputs, inputs: sources } = evidencePaths(options);
  const anchor = cleanHead(root, expectedHead, io);
  const receipt: Record<string, unknown> = candidate !== null && typeof candidate === "object" ?
    candidate as Record<string, unknown> : {};
  if (Object.hasOwn(receipt, "tools") !== Boolean(toolPlan))
    throw new Error("Receipt tool selection changed");
  if (Object.hasOwn(receipt, "artifacts") !== Boolean(outputs))
    throw new Error("Receipt artifact selection changed");
  if (Object.hasOwn(receipt, "inputs") !== Boolean(sources))
    throw new Error("Receipt input selection changed");
  if (Object.hasOwn(receipt, "profile") !== Boolean(profile) ||
    (profile && (!fields(receipt.profile, ["name", "policyDigest"]) ||
      receipt.profile.name !== profile.name || receipt.profile.policyDigest !== profile.policyDigest)))
    throw new Error("Receipt profile or requirements changed");
  if (!fields(candidate, [
      "kind", "version", "head", ...(profile ? ["profile"] : []),
      "manifestDigest", "reportDigest", ...(outputs ? ["artifacts"] : []),
      ...(sources ? ["inputs"] : []), ...(toolPlan ? ["tools"] : []), "report",
    ]) || receipt.kind !== RECEIPT_KIND || receipt.version !== 1)
    throw new Error("Invalid Mach Verify receipt shape or version");
  if (receipt.head !== expectedHead)
    throw new Error("Receipt belongs to a different Git commit");
  if (receipt.manifestDigest !== io.digest(expected))
    throw new Error("Receipt gate configuration changed");
  const { report } = receipt;
  if (!fields(report, ["version", "status", "gates"]) || report.version !== 1 ||
      report.status !== "passed" || !Array.isArray(report.gates) ||
      report.gates.length !== expected.gates.length)
    throw new Error("Receipt does not contain a complete passing report");
  const gates: unknown[] = report.gates;
  for (const [i, gate] of gates.entries()) {
    if (!fields(gate, ["id", "status", "exitCode", "signal", "stdout", "stderr"]) ||
      gate.id !== expected.gates[i]?.id || gate.status !== "passed" || gate.exitCode !== 0 ||
      gate.signal !== null || !captured(gate.stdout) || !captured(gate.stderr))
      throw new Error("Receipt gate results do not match the complete passing gate plan");
  }
  if (receipt.reportDigest !== io.digest(report))
    throw new Error("Receipt report digest mismatch");
  let versions: ToolVersion[] | undefined;
  if (toolPlan) {
    const { tools } = receipt;
    if (!fields(tools, ["planDigest", "versions"]) || tools.planDigest !== io.digest(toolPlan))
      throw new Error("Receipt tool probe configuration changed");
    if (!Array.isArray(tools.versions) || tools.versions.length !== toolPlan.gates.length)
      throw new Error("Receipt tool version record is invalid");
    versions = [];
    for (const [i, { id }] of toolPlan.gates.entries()) {
      const observed: unknown = tools.versions[i];
      if (!fields(observed, ["id", "version"]) || observed.id !== id || !isVersionLine(observed.version))
        throw new Error("Receipt tool version record is invalid");
      versions.push({ id, version: observed.version });
    }
  }
  return {
    anchor, ...(versions ? { versions } : {}),
    finish() {
      if (outputs) verifyFileEvidence(anchor, outputs, receipt.artifacts, "artifact", io);
      if (sources) verifyFileEvidence(anchor, sources, receipt.inputs, "input", io);
      if (outputs || sources || toolPlan) cleanHead(anchor, expectedHead, io);
      return {
        kind: RECEIPT_KIND, version: 1, status: "verified", head: expectedHead,
        gateCount: expected.gates.length, ...(outputs ? { artifactCount: outputs.length } : {}),
        ...(sources ? { inputCount: sources.length } : {}),
        ...(toolPlan ? { toolCount: toolPlan.gates.length } : {}), ...(profile ? { profile } : {}),
      };
    },
  };
}

export function checkReceiptCore(root: string, manifest: unknown, expectedHead: string, receipt: unknown,
  selection: ProfileSelection | undefined, options: ReceiptOptions | undefined, io: ReceiptIO): VerifiedReceipt {
  if (options?.tools !== undefined)
    throw new Error("Use checkReceiptWithTools to validate tool observations");
  return prepareReceiptCheck(root, manifest, expectedHead, receipt, selection, options, io).finish();
}

export async function checkReceiptWithToolsCore(root: string, manifest: unknown, expectedHead: string, receipt: unknown,
  selection: ProfileSelection | undefined, options: ReceiptOptions | undefined, io: ReceiptIO): Promise<VerifiedReceipt> {
  const plan = normalizeTools(options?.tools);
  if (!plan) throw new Error("Tool receipt validation requires a trusted tool manifest");
  const prepared = prepareReceiptCheck(root, manifest, expectedHead, receipt, selection, options, io, plan);
  if (!prepared.versions) throw new Error("Receipt tool version record is invalid");
  const actual = await observeToolsCore(prepared.anchor, plan, options?.signal, io.runGates);
  confirmToolVersions(actual, prepared.versions);
  return prepared.finish();
}
