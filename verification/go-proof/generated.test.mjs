import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { goProofEnv } from "../../languages/go/adapter/architect.mjs";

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

test("P3b1: unified Go CLI uses required native gates and revision-bound receipts", {timeout:180000}, (t) => {
  const root = mkdtempSync(join(tmpdir(),"mach-unified-go-"));
  t.after(() => rmSync(root,{recursive:true,force:true}));
  const mach = inRepo("scripts/mach.ts");
  const invoke = (...args) => run(root,process.execPath,[mach,...args]);
  const created = invoke("create","unified-go","--preset","backend","--lang","go");
  assert.equal(created.status,0,created.stderr);
  const app = join(root,"unified-go");
  const flags = ["--root",app,"--lang","go","--preset","backend"];
  const ready = invoke("doctor",...flags);
  assert.equal(ready.status,0,ready.stderr+ready.stdout);
  assert.equal(JSON.parse(ready.stdout).status,"ready");
  for (const command of ["build","test"]) {
    const result = invoke(command,...flags);
    assert.equal(result.status,0,result.stderr+result.stdout);
    assert.equal(JSON.parse(result.stdout).gates[0].id,"native-"+command);
  }
  assert.equal(invoke("setup",...flags).status,2);
  writeFileSync(join(app,"mach.gates.json"),JSON.stringify({version:1,gates:[]}));
  const git = (...args) => {
    const result = run(app,"git",args);
    assert.equal(result.status,0,result.stderr);
    return result.stdout.trim();
  };
  git("init");
  git("add",".");
  git("-c","user.name=Mach Test","-c","user.email=mach@example.invalid","-c","commit.gpgsign=false","commit","-m","fixture");
  const head = git("rev-parse","HEAD");
  const issued = invoke("verify",...flags,"--expected-head",head);
  assert.equal(issued.status,0,issued.stderr+issued.stdout);
  const receipt = JSON.parse(issued.stdout);
  assert.equal(receipt.head,head);
  assert.deepEqual(receipt.report.gates.map(g=>[g.id,g.status]),[["go-build","passed"],["go-test","passed"]]);
  const file = join(root,"receipt.json");
  writeFileSync(file,issued.stdout);
  const checked = invoke("verify",...flags,"--expected-head",head,"--check-receipt",file);
  assert.equal(checked.status,0,checked.stderr+checked.stdout);
  assert.equal(JSON.parse(checked.stdout).status,"verified");
  receipt.report.gates.pop();
  writeFileSync(file,JSON.stringify(receipt));
  assert.equal(invoke("verify",...flags,"--expected-head",head,"--check-receipt",file).status,2);
  writeFileSync(join(app,"internal/domain/broken.go"),"package domain\nthis is invalid Go\n");
  assert.equal(invoke("verify",...flags,"--expected-head",head).status,2);
  const bad = invoke("verify",...flags);
  assert.equal(bad.status,1,bad.stderr+bad.stdout);
  assert.equal(JSON.parse(bad.stdout).status,"failed");
});
