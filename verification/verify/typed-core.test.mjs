import assert from "node:assert/strict";
import { test } from "node:test";
import { gateResult, runGatesCore } from "../../packages/mach-verify/src/operations/runner.ts";
import { captureFileEvidenceCore } from "../../packages/mach-verify/src/operations/artifacts.ts";
import { observeToolsCore } from "../../packages/mach-verify/src/operations/tools.ts";

const stream = { text: "", truncated: false };
const gate = (id) => ({ id, argv: ["tool", id], cwd: ".", timeoutMs: 1000 });
const manifest = { version: 1, gates: [gate("build"), gate("test")] };
const pass = (id) => gateResult(id, "passed", 0, null, stream, stream);
const io = (execute) => ({ realpath: (root) => root, isDirectory: () => true, execute });

test("typed runner cannot construct an inconsistent passing result", () => {
  for (const [code, signal, message] of [[1, null, undefined], [0, "SIGTERM", undefined], [0, null, "error"]]) {
    assert.throws(() => gateResult("build", "passed", code, signal, stream, stream, message), /Invalid passing/);
  }
  assert.deepEqual(pass("build"), { id: "build", status: "passed", exitCode: 0, signal: null, stdout: stream, stderr: stream });
});

test("typed scheduling preserves order, failure and cancellation without invoking skipped gates", async () => {
  const signal = { aborted: false };
  const calls = [];
  const report = await runGatesCore("/root", manifest, { signal }, io(async (_root, current) => {
    calls.push(current.id);
    signal.aborted = true;
    return gateResult(current.id, "canceled", null, null, stream, stream, "gate canceled");
  }));
  assert.deepEqual(calls, ["build"]);
  assert.equal(report.status, "failed");
  assert.deepEqual(report.gates.map(({ status }) => status), ["canceled", "skipped"]);
  await assert.rejects(runGatesCore("/root", manifest, {}, io(async () => pass("wrong"))), /mismatched gate ID/);
});

test("artifact selection is sorted and the cumulative byte budget reaches the native adapter", () => {
  const calls = [];
  const result = captureFileEvidenceCore("/root", ["b", "a"], "input", (_root, file, remaining) => {
    calls.push([file, remaining]);
    return { path: file, bytes: 8, sha256: "a".repeat(64) };
  });
  assert.deepEqual(calls, [["a", 128 * 1024 * 1024], ["b", 128 * 1024 * 1024 - 8]]);
  assert.deepEqual(result.map(({ path }) => path), ["a", "b"]);
  assert.throws(() => captureFileEvidenceCore("/root", ["a", "A"], "input", () => { throw new Error("must not execute"); }), /Duplicate/);
});

test("tool observations stop before later probes when output is invalid", async () => {
  const calls = [];
  await assert.rejects(observeToolsCore("/root", manifest, undefined, async (_root, plan) => {
    const id = plan.gates[0].id;
    calls.push(id);
    return { version: 1, status: "passed", gates: [pass(id)] };
  }), /expected one short version line/);
  assert.deepEqual(calls, ["build"]);
});
