import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { goProofEnv } from "../../packages/mach-architect/src/go.mjs";

const pathInRepo = (file) =>
  fileURLToPath(new URL("../../" + file, import.meta.url));
const example = pathInRepo("examples/go-backend");
const cli = pathInRepo("packages/mach-architect/src/go-cli.mjs");
const tsCli = pathInRepo("packages/mach-architect/src/cli.mjs");
const node = process.execPath;

function execute(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    timeout: 60_000,
    ...options,
  });
  assert.ifError(result.error);
  return result;
}

const checkGo = (root, policy) =>
  execute(node, [cli, "--root", root, "--policy", policy]);
const nativeGo = (cwd, ...args) =>
  execute("go", args, { cwd, env: goProofEnv() });

test("Go build and tests pass, but the shared policy detects a compiler-legal forbidden package edge", (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "go-shared-policy-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const goRoot = join(tmp, "service");
  cpSync(example, goRoot, { recursive: true });
  const policy = join(goRoot, "mach.architect.json");

  const version = nativeGo(goRoot, "version");
  assert.equal(version.status, 0, version.stderr);
  assert.match(version.stdout, /go version go1\.27\.4(?:\s|$)/);
  for (const command of ["build", "test"]) {
    const pass = nativeGo(goRoot, command, "-buildvcs=false", "./...");
    assert.equal(pass.status, 0, pass.stderr || pass.stdout);
  }
  const clean = checkGo(goRoot, policy);
  assert.equal(clean.status, 0, clean.stderr);
  assert.equal(clean.stdout, checkGo(goRoot, policy).stdout);
  assert.deepEqual(JSON.parse(clean.stdout), {
    language: "go",
    packages: [
      "cmd/server",
      "internal/app",
      "internal/domain",
      "internal/infrastructure",
    ],
    diagnostics: [],
  });

  const invalid = join(goRoot, "internal", "domain", "bad_dependency.go");
  writeFileSync(
    invalid,
    'package domain\nimport _ "example.com/mach/go-backend/internal/infrastructure"\n',
  );
  const buildsAnyway = nativeGo(goRoot, "build", "-buildvcs=false", "./...");
  assert.equal(buildsAnyway.status, 0, buildsAnyway.stderr);
  const bad = checkGo(goRoot, policy);
  assert.equal(bad.status, 1, bad.stderr);
  assert.deepEqual(JSON.parse(bad.stdout).diagnostics, [
    {
      code: "ARCH-001",
      message:
        "internal/domain -> internal/infrastructure: forbidden dependency (domain -> infrastructure)",
      file: "internal/domain",
      line: null,
      column: null,
    },
  ]);

  // Reuse the exact same policy to inspect compiler-resolved TypeScript files.
  const tsRoot = join(tmp, "typescript");
  for (const [file, text] of [
    [
      "internal/domain/order.ts",
      "import { price } from '../infrastructure/catalog.js'; export const quote = price * 2;",
    ],
    ["internal/infrastructure/catalog.ts", "export const price = 1299;"],
  ]) {
    const absolute = join(tsRoot, file);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, text);
  }
  const tsconfig = join(tsRoot, "tsconfig.json");
  writeFileSync(
    tsconfig,
    JSON.stringify({
      compilerOptions: { module: "NodeNext" },
      include: ["internal/**/*.ts"],
    }),
  );
  const ts = execute(node, [
    tsCli,
    "check",
    "--root",
    tsRoot,
    "--tsconfig",
    tsconfig,
    "--policy",
    policy,
    "--format",
    "json",
  ]);
  assert.equal(ts.status, 1);
  assert.deepEqual(
    JSON.parse(ts.stdout).diagnostics.map(({ code }) => code),
    ["ARCH-001"],
  );

  writeFileSync(
    invalid,
    'package domain\nimport _ "example.com/mach/go-backend/not-present"\n',
  );
  const failedDiscovery = checkGo(goRoot, policy);
  assert.equal(failedDiscovery.status, 2);
  assert.equal(failedDiscovery.stdout, "");
  assert.match(failedDiscovery.stderr, /Go package discovery failed/);

  const badRoot = checkGo(join(goRoot, "internal"), policy);
  assert.equal(badRoot.status, 2);
  assert.match(badRoot.stderr, /explicit Go module root/);
});
