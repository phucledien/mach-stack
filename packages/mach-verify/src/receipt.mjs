import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { captureFileEvidence, normalizeEvidencePaths } from "./artifacts.mjs";
import { planFor } from "./profiles.mjs";
import { runGates } from "./runner.mjs";
import { isVersionLine, normalizeTools, observeTools } from "./tools.mjs";

const RECEIPT_KIND = "mach-verify-receipt";
const FULL_COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const digest = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

function git(root, ...args) {
  // Ignore caller Git overrides that could select a different index or worktree.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
  );
  return execFileSync(
    "git",
    [
      "--no-replace-objects",
      "--no-optional-locks",
      "-c",
      "core.fsmonitor=false",
      ...args,
    ],
    {
      cwd: root,
      env,
      encoding: "utf8",
      timeout: 10_000,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
}

function cleanHead(root, expectedHead) {
  if (typeof expectedHead !== "string" || !FULL_COMMIT.test(expectedHead)) {
    throw new Error("Expected a full lowercase Git commit ID");
  }
  const anchor = realpathSync(root);
  if (
    realpathSync(
      git(anchor, "rev-parse", "--show-toplevel").replace(/\r?\n$/, ""),
    ) !== anchor
  ) {
    throw new Error("Receipt root must be the Git worktree root");
  }
  const head = () =>
    git(anchor, "rev-parse", "--verify", "HEAD^{commit}").trim();
  if (head() !== expectedHead)
    throw new Error("Git HEAD does not match --expected-head");

  const indexFlags = git(anchor, "ls-files", "-v", "-z")
    .split("\0")
    .filter(Boolean);
  if (indexFlags.some((record) => /^[a-zS] /.test(record))) {
    throw new Error(
      "Receipt mode does not support assume-unchanged or skip-worktree files",
    );
  }
  const index = git(anchor, "ls-files", "--stage", "-z").split("\0");
  if (index.some((record) => record.startsWith("160000 "))) {
    throw new Error("Receipt mode does not support submodules");
  }
  if (
    git(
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

function fields(value, expected) {
  return (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === expected.length &&
    expected.every((key) => Object.hasOwn(value, key))
  );
}
function captured(stream) {
  return (
    fields(stream, ["text", "truncated"]) &&
    typeof stream.text === "string" &&
    stream.text.length <= 65536 &&
    typeof stream.truncated === "boolean"
  );
}

function evidencePaths(options) {
  const artifacts = normalizeEvidencePaths(options?.artifacts, "artifact");
  const inputs = normalizeEvidencePaths(options?.inputs, "input");
  const outputPaths = new Set(artifacts?.map((file) => file.toLowerCase()));
  if (inputs?.some((file) => outputPaths.has(file.toLowerCase()))) {
    throw new Error("Input and artifact paths must not overlap");
  }
  return { artifacts, inputs };
}

function verifyFileEvidence(anchor, paths, saved, kind) {
  if (
    !Array.isArray(saved) ||
    saved.length !== paths.length ||
    paths.some((file, i) => {
      const entry = saved[i];
      return (
        !fields(entry, ["path", "bytes", "sha256"]) ||
        entry.path !== file ||
        !Number.isSafeInteger(entry.bytes) ||
        entry.bytes < 0 ||
        typeof entry.sha256 !== "string" ||
        !/^[a-f0-9]{64}$/.test(entry.sha256)
      );
    })
  ) {
    throw new Error(`Receipt ${kind} selection or record is invalid`);
  }
  for (const [i, actual] of captureFileEvidence(
    anchor,
    paths,
    kind,
  ).entries()) {
    if (actual.bytes !== saved[i].bytes || actual.sha256 !== saved[i].sha256) {
      throw new Error(`Receipt ${kind} bytes changed: ${actual.path}`);
    }
  }
}

function confirmToolVersions(actual, saved) {
  for (const [i, { id, version }] of actual.entries()) {
    if (version !== saved[i].version) {
      throw new Error(`Receipt tool version changed: ${id}`);
    }
  }
}

export async function issueReceipt(
  root,
  manifest,
  expectedHead,
  selection,
  options,
) {
  const { manifest: effective, profile } = planFor(manifest, selection);
  const { artifacts: outputs, inputs: sources } = evidencePaths(options);
  const anchor = cleanHead(root, expectedHead);
  const toolPlan = normalizeTools(options?.tools);
  const inputs = sources && captureFileEvidence(anchor, sources, "input");
  const signal = options?.signal;
  const versions = toolPlan && (await observeTools(anchor, toolPlan, signal));
  if (toolPlan) cleanHead(anchor, expectedHead);
  const report = await runGates(anchor, effective, options);
  const passing = report.status === "passed";
  if (passing && toolPlan) {
    confirmToolVersions(await observeTools(anchor, toolPlan, signal), versions);
  }
  const artifacts =
    outputs &&
    (passing ? captureFileEvidence(anchor, outputs, "artifact") : []);
  if (passing && sources) verifyFileEvidence(anchor, sources, inputs, "input");
  cleanHead(anchor, expectedHead);
  return {
    kind: RECEIPT_KIND,
    version: 1,
    head: expectedHead,
    ...(profile ? { profile } : {}),
    manifestDigest: digest(effective),
    reportDigest: digest(report),
    ...(artifacts ? { artifacts } : {}),
    ...(inputs ? { inputs } : {}),
    ...(toolPlan ? { tools: { planDigest: digest(toolPlan), versions } } : {}),
    report,
  };
}

function prepareReceiptCheck(
  root,
  manifest,
  expectedHead,
  receipt,
  selection,
  options,
  toolPlan,
) {
  const { manifest: expected, profile } = planFor(manifest, selection);
  const { artifacts: outputs, inputs: sources } = evidencePaths(options);
  const anchor = cleanHead(root, expectedHead);
  if (Object.hasOwn(receipt ?? {}, "tools") !== Boolean(toolPlan)) {
    throw new Error("Receipt tool selection changed");
  }
  if (Object.hasOwn(receipt ?? {}, "artifacts") !== Boolean(outputs)) {
    throw new Error("Receipt artifact selection changed");
  }
  if (Object.hasOwn(receipt ?? {}, "inputs") !== Boolean(sources)) {
    throw new Error("Receipt input selection changed");
  }
  if (
    Object.hasOwn(receipt ?? {}, "profile") !== Boolean(profile) ||
    (profile &&
      (!fields(receipt.profile, ["name", "policyDigest"]) ||
        receipt.profile.name !== profile.name ||
        receipt.profile.policyDigest !== profile.policyDigest))
  ) {
    throw new Error("Receipt profile or requirements changed");
  }
  if (
    !fields(receipt, [
      "kind",
      "version",
      "head",
      ...(profile ? ["profile"] : []),
      "manifestDigest",
      "reportDigest",
      ...(outputs ? ["artifacts"] : []),
      ...(sources ? ["inputs"] : []),
      ...(toolPlan ? ["tools"] : []),
      "report",
    ]) ||
    receipt.kind !== RECEIPT_KIND ||
    receipt.version !== 1
  ) {
    throw new Error("Invalid Mach Verify receipt shape or version");
  }
  if (receipt.head !== expectedHead)
    throw new Error("Receipt belongs to a different Git commit");
  if (receipt.manifestDigest !== digest(expected))
    throw new Error("Receipt gate configuration changed");
  const { report } = receipt;
  if (
    !fields(report, ["version", "status", "gates"]) ||
    report.version !== 1 ||
    report.status !== "passed" ||
    !Array.isArray(report.gates) ||
    report.gates.length !== expected.gates.length
  ) {
    throw new Error("Receipt does not contain a complete passing report");
  }
  for (const [i, gate] of report.gates.entries()) {
    if (
      !fields(gate, [
        "id",
        "status",
        "exitCode",
        "signal",
        "stdout",
        "stderr",
      ]) ||
      gate.id !== expected.gates[i].id ||
      gate.status !== "passed" ||
      gate.exitCode !== 0 ||
      gate.signal !== null ||
      !captured(gate.stdout) ||
      !captured(gate.stderr)
    ) {
      throw new Error(
        "Receipt gate results do not match the complete passing gate plan",
      );
    }
  }
  if (receipt.reportDigest !== digest(report))
    throw new Error("Receipt report digest mismatch");
  if (toolPlan) {
    const { tools } = receipt;
    if (
      !fields(tools, ["planDigest", "versions"]) ||
      tools.planDigest !== digest(toolPlan)
    ) {
      throw new Error("Receipt tool probe configuration changed");
    }
    if (
      !Array.isArray(tools.versions) ||
      tools.versions.length !== toolPlan.gates.length ||
      toolPlan.gates.some(({ id }, i) => {
        const observed = tools.versions[i];
        return (
          !fields(observed, ["id", "version"]) ||
          observed.id !== id ||
          !isVersionLine(observed.version)
        );
      })
    ) {
      throw new Error("Receipt tool version record is invalid");
    }
  }
  return {
    anchor,
    finish() {
      if (outputs)
        verifyFileEvidence(anchor, outputs, receipt.artifacts, "artifact");
      if (sources) verifyFileEvidence(anchor, sources, receipt.inputs, "input");
      if (outputs || sources || toolPlan) cleanHead(anchor, expectedHead);
      return {
        kind: RECEIPT_KIND,
        version: 1,
        status: "verified",
        head: expectedHead,
        gateCount: expected.gates.length,
        ...(outputs ? { artifactCount: outputs.length } : {}),
        ...(sources ? { inputCount: sources.length } : {}),
        ...(toolPlan ? { toolCount: toolPlan.gates.length } : {}),
        ...(profile ? { profile } : {}),
      };
    },
  };
}

export function checkReceipt(
  root,
  manifest,
  expectedHead,
  receipt,
  selection,
  options,
) {
  if (options?.tools !== undefined) {
    throw new Error("Use checkReceiptWithTools to validate tool observations");
  }
  return prepareReceiptCheck(
    root,
    manifest,
    expectedHead,
    receipt,
    selection,
    options,
  ).finish();
}

export async function checkReceiptWithTools(
  root,
  manifest,
  expectedHead,
  receipt,
  selection,
  options,
) {
  const plan = normalizeTools(options?.tools);
  if (!plan)
    throw new Error("Tool receipt validation requires a trusted tool manifest");
  const prepared = prepareReceiptCheck(
    root,
    manifest,
    expectedHead,
    receipt,
    selection,
    options,
    plan,
  );
  const actual = await observeTools(prepared.anchor, plan, options?.signal);
  confirmToolVersions(actual, receipt.tools.versions);
  return prepared.finish();
}
