import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  checkReceiptWithTools,
  issueReceipt,
} from "../../packages/mach-verify/src/receipt.mjs";

const CLI = fileURLToPath(
  new URL("../../packages/mach-verify/src/cli.mjs", import.meta.url),
);
const command = (id, script, timeoutMs = 5000) => ({
  id,
  argv: [process.execPath, "-e", script],
  cwd: ".",
  timeoutMs,
});
const gate = "require('node:fs').appendFileSync('dist/gate-runs', 'x')";
const plan = (script = gate) => ({
  version: 1,
  gates: [command("gate", script)],
});
const readVersion =
  "const f=require('node:fs'); console.log(f.readFileSync('dist/version','utf8')); console.error('not stored')";
const tools = { version: 1, tools: [command("runtime", readVersion)] };

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "mach-tools-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  git("init", "-q");
  git("config", "user.name", "Mach fixture");
  git("config", "user.email", "mach-fixture@example.test");
  git("config", "commit.gpgsign", "false");
  writeFileSync(join(root, ".gitignore"), "dist/\n");
  git("add", ".gitignore");
  git("commit", "-qm", "initial fixture");
  mkdirSync(join(root, "dist"));
  writeFileSync(join(root, "dist/version"), "v1.2.3");
  return { root, head: git("rev-parse", "HEAD") };
}

test("CLI binds versions and validates by rerunning probes, never gates", (t) => {
  const { root, head } = fixture(t);
  const gates = join(root, "dist/gates.json");
  const config = join(root, "dist/tools.json");
  const file = join(root, "dist/receipt.json");
  writeFileSync(gates, JSON.stringify(plan()));
  writeFileSync(config, JSON.stringify(tools));
  const run = (...args) =>
    spawnSync(
      process.execPath,
      [CLI, "--root", root, "--gates", gates, ...args],
      { encoding: "utf8" },
    );
  assert.match(run("--tools", config).stderr, /requires --expected-head/);
  const base = ["--expected-head", head];
  const issued = run(...base, "--tools", config, "--input", "dist/version");
  assert.equal(issued.status, 0, issued.stderr);
  const parsed = JSON.parse(issued.stdout);
  assert.match(parsed.tools.planDigest, /^[a-f0-9]{64}$/);
  assert.deepEqual(parsed.tools.versions, [
    { id: "runtime", version: "v1.2.3" },
  ]);
  assert.equal(issued.stdout.includes("not stored"), false);
  writeFileSync(file, issued.stdout);
  const check = (...args) =>
    run(...base, "--input", "dist/version", "--check-receipt", file, ...args);
  assert.match(check().stderr, /tool selection changed/);
  const checked = check("--tools", config);
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(JSON.parse(checked.stdout).toolCount, 1);
  assert.equal(readFileSync(join(root, "dist/gate-runs"), "utf8"), "x");
  const malformed = structuredClone(parsed);
  malformed.tools.versions[0].id = "wrong-id";
  writeFileSync(file, JSON.stringify(malformed));
  assert.match(check("--tools", config).stderr, /version record is invalid/);
  writeFileSync(file, issued.stdout);

  const counterfeit = {
    version: 1,
    tools: [
      command(
        "runtime",
        "require('node:fs').writeFileSync('dist/must-not-run',''); console.log('v1.2.3');",
      ),
    ],
  };
  writeFileSync(config, JSON.stringify(counterfeit));
  assert.match(check("--tools", config).stderr, /probe configuration changed/);
  assert.equal(existsSync(join(root, "dist/must-not-run")), false);

  writeFileSync(config, JSON.stringify(tools));
  writeFileSync(join(root, "dist/version"), "v1.2.4");
  assert.match(
    check("--tools", config).stderr,
    /tool version changed: runtime/,
  );
  assert.equal(readFileSync(join(root, "dist/gate-runs"), "utf8"), "x");
});

test("version changes during passing gates reject issuance", async (t) => {
  const { root, head } = fixture(t);
  const change = plan(
    "require('node:fs').writeFileSync('dist/version', 'v2.0.0')",
  );
  await assert.rejects(
    issueReceipt(root, change, head, undefined, { tools }),
    /tool version changed/,
  );
});

test("bad probes stop before gates; failed receipts cannot rerun probes", async (t) => {
  const { root, head } = fixture(t);
  for (const [probe, message] of [
    [command("empty", "console.error('private')"), /one short version line/],
    [
      command("multiple", "console.log('v1'); console.log('v2');"),
      /one short version line/,
    ],
    [
      command("long", "console.log('1'.repeat(129));"),
      /one short version line/,
    ],
    [command("timeout", "setInterval(() => {}, 1000);", 25), /timed-out/],
    [
      command("fail", "console.error('private'); process.exit(1)"),
      /probe fail: failed/,
    ],
    [{ ...tools.tools[0], timeoutMs: 5001 }, /command limits/],
  ]) {
    await assert.rejects(
      issueReceipt(root, plan(), head, undefined, {
        tools: { version: 1, tools: [probe] },
      }),
      (error) =>
        message.test(error.message) && !error.message.includes("private"),
    );
  }
  await assert.rejects(
    issueReceipt(root, plan(), head, undefined, {
      tools,
      signal: AbortSignal.abort(),
    }),
    /canceled/,
  );
  assert.equal(existsSync(join(root, "dist/gate-runs")), false);

  const failed = plan("process.exit(1)");
  const receipt = await issueReceipt(root, failed, head, undefined, { tools });
  assert.equal(receipt.report.status, "failed");
  rmSync(join(root, "dist/version"));
  await assert.rejects(
    checkReceiptWithTools(root, failed, head, receipt, undefined, { tools }),
    /complete passing report/,
  );
});
