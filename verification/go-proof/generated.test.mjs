import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { goProofEnv } from "../../packages/mach-architect/src/go.mjs";

const inRepo = (file) =>
  fileURLToPath(new URL(`../../${file}`, import.meta.url));
const run = (cwd, command, args) => {
  const r = spawnSync(command, args, {
    cwd,
    env: goProofEnv(),
    encoding: "utf8",
    timeout: 120_000,
  });
  assert.ifError(r.error);
  return r;
};

test("generated Go backend runs native Verify gates and rejects a compiler-legal bad edge", {
  timeout: 180_000,
}, (t) => {
  const root = mkdtempSync(join(tmpdir(), "mach-go-generated-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const generated = run(root, process.execPath, [
    inRepo("packages/create-mach/src/cli.mjs"),
    "quote-api",
    "--preset",
    "backend",
    "--lang",
    "go",
  ]);
  assert.equal(generated.status, 0, generated.stderr);
  const app = join(root, "quote-api");
  const verify = () =>
    run(app, process.execPath, [
      inRepo("packages/mach-verify/src/cli.mjs"),
      "--root",
      ".",
      "--gates",
      "mach.gates.json",
    ]);
  const check = () =>
    run(app, process.execPath, [
      inRepo("packages/mach-architect/src/go-cli.mjs"),
      "--root",
      ".",
      "--policy",
      "mach.architect.json",
    ]);
  const good = verify();
  assert.equal(good.status, 0, good.stderr || good.stdout);
  assert.deepEqual(
    JSON.parse(good.stdout).gates.map(({ id, status }) => [id, status]),
    [
      ["go-build", "passed"],
      ["go-test", "passed"],
    ],
  );
  const clean = check();
  assert.equal(clean.status, 0, clean.stderr || clean.stdout);
  writeFileSync(
    join(app, "internal/domain/negative.go"),
    'package domain\nimport _ "example.com/quote-api/internal/infrastructure"\n',
  );
  const compiler = run(app, "go", ["build", "-buildvcs=false", "./..."]);
  assert.equal(compiler.status, 0, compiler.stderr);
  const bad = check();
  assert.equal(bad.status, 1, bad.stderr);
  assert.deepEqual(
    JSON.parse(bad.stdout).diagnostics.map(({ code }) => code),
    ["ARCH-001"],
  );
});
