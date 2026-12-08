import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { runGates } from "../../packages/mach-verify/src/runner.mjs";

const cli = fileURLToPath(
  new URL("../../packages/mach-verify/src/cli.mjs", import.meta.url),
);
const node = process.execPath;

function workspace(t) {
  const root = mkdtempSync(join(tmpdir(), "mach-gates-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

const gate = (id, argv, options = {}) => ({
  id,
  argv,
  cwd: ".",
  timeoutMs: 5000,
  ...options,
});
const manifest = (...gates) => ({ version: 1, gates });

test("native child arguments stay literal and each gate uses its configured cwd", async (t) => {
  const root = workspace(t);
  mkdirSync(join(root, "sub"));
  const arg = "$HOME ; && literal *";
  const run = await runGates(
    root,
    manifest(
      gate(
        "cwd",
        [
          node,
          "-e",
          "console.log(require('node:path').basename(process.cwd()))",
        ],
        { cwd: "sub" },
      ),
      gate("literal", [
        node,
        "-e",
        "console.log(process.argv[1]); console.error('note')",
        arg,
      ]),
    ),
  );
  assert.equal(run.version, 1);
  assert.equal(run.status, "passed");
  assert.equal(run.gates[0].stdout.text, "sub\n");
  assert.deepEqual(run.gates[1], {
    id: "literal",
    status: "passed",
    exitCode: 0,
    signal: null,
    stdout: { text: arg + "\n", truncated: false },
    stderr: { text: "note\n", truncated: false },
  });
});

test("nonzero, timeout and infrastructure errors cannot pass, and do not hide later gates", async (t) => {
  const root = workspace(t);
  const result = await runGates(
    root,
    manifest(
      gate("nonzero", [
        node,
        "-e",
        "console.error('bad test'); process.exitCode=7",
      ]),
      gate("timeout", [node, "-e", "setInterval(() => {}, 50)"], {
        timeoutMs: 250,
      }),
      gate("missing", [join(root, "missing-executable")]),
      gate("missing-cwd", [node, "-v"], { cwd: "no-such-directory" }),
      gate("last", [node, "-v"]),
    ),
  );
  assert.equal(result.status, "failed");
  assert.deepEqual(
    result.gates.map(({ id, status, exitCode }) => [id, status, exitCode]),
    [
      ["nonzero", "failed", 7],
      ["timeout", "timed-out", null],
      ["missing", "infrastructure-error", null],
      ["missing-cwd", "infrastructure-error", null],
      ["last", "passed", 0],
    ],
  );
  assert.equal(result.gates[0].stderr.text, "bad test\n");
  assert.match(result.gates[1].message, /exceeded 250 ms/);
});

test("capture limits both streams without disguising success or a noisy failure", async (t) => {
  const root = workspace(t);
  const result = await runGates(
    root,
    manifest(
      gate("noisy", [
        node,
        "-e",
        "process.stdout.write('o'.repeat(70000)); process.stderr.write('e'.repeat(70001)); process.exitCode=3;",
      ]),
    ),
  );
  const [got] = result.gates;
  assert.equal(got.exitCode, 3);
  assert.equal(got.status, "failed");
  assert.deepEqual(got.stdout, { text: "o".repeat(65536), truncated: true });
  assert.deepEqual(got.stderr, { text: "e".repeat(65536), truncated: true });
});

test("invalid input is rejected before commands and symlink cwd cannot escape root", async (t) => {
  const root = workspace(t);
  const outside = workspace(t);
  const marker = join(root, "should-not-exist");
  const first = gate("first", [
    node,
    "-e",
    "require('node:fs').writeFileSync(process.argv[1], 'oops')",
    marker,
  ]);
  for (const invalid of [
    manifest(),
    { ...manifest(first), version: 2 },
    manifest(first, first),
    manifest(first, gate("invalid", [node], { cwd: "../escape" })),
    manifest(first, gate("invalid", [node], { timeoutMs: 120001 })),
    manifest(first, gate("invalid", [node], { extra: true })),
  ]) {
    await assert.rejects(runGates(root, invalid));
  }
  if (process.platform !== "win32") {
    symlinkSync(outside, join(root, "escape"), "dir");
    const denied = await runGates(root, manifest({ ...first, cwd: "escape" }));
    assert.equal(denied.gates[0].status, "infrastructure-error");
    assert.match(denied.gates[0].message, /outside the project root/);
  }
  assert.equal(existsSync(marker), false);
});

test("CLI emits only JSON for a valid invocation and no pass report on bad config", (t) => {
  const root = workspace(t);
  const file = join(root, "check.json");
  const run = () =>
    spawnSync(node, [cli, "--root", root, "--gates", file], {
      encoding: "utf8",
    });
  writeFileSync(file, JSON.stringify(manifest(gate("works", [node, "-v"]))));
  const pass = run();
  assert.equal(pass.status, 0, pass.stderr);
  assert.equal(JSON.parse(pass.stdout).status, "passed");
  writeFileSync(
    file,
    JSON.stringify(manifest(gate("broken", [node, "-e", "process.exit(9)"]))),
  );
  const fail = run();
  assert.equal(fail.status, 1, fail.stderr);
  assert.equal(JSON.parse(fail.stdout).gates[0].exitCode, 9);
  writeFileSync(file, "{}");
  const invalid = run();
  assert.equal(invalid.status, 2);
  assert.equal(invalid.stdout, "");
});

test("a pre-aborted run skips every gate without launching a process", async (t) => {
  const root = workspace(t);
  const marker = join(root, "must-not-exist");
  const argv = [
    node,
    "-e",
    "require('node:fs').writeFileSync(process.argv[1], '')",
    marker,
  ];
  const report = await runGates(
    root,
    manifest(gate("one", argv), gate("two", argv)),
    { signal: AbortSignal.abort() },
  );
  assert.equal(report.status, "failed");
  assert.deepEqual(
    report.gates.map(({ status }) => status),
    ["skipped", "skipped"],
  );
  assert.equal(existsSync(marker), false);
});
