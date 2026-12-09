import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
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
  const unified = () => run(app,process.execPath,[inRepo("scripts/mach.ts"),"architect","--lang","go","check","--root",".","--policy","mach.architect.json"]);
  const clean = check();
  assert.equal(clean.status, 0, clean.stderr || clean.stdout);
  assert.deepEqual(JSON.parse(unified().stdout),JSON.parse(clean.stdout));
  writeFileSync(
    join(app, "internal/domain/negative.go"),
    'package domain\nimport _ "example.com/quote-api/internal/infrastructure"\n',
  );
  const compiler = run(app, "go", ["build", "-buildvcs=false", "./..."]);
  assert.equal(compiler.status, 0, compiler.stderr);
  const bad = check();
  assert.equal(bad.status, 1, bad.stderr);
  const unifiedBad = unified();
  assert.equal(unifiedBad.status,1,unifiedBad.stderr);
  assert.deepEqual(JSON.parse(unifiedBad.stdout),JSON.parse(bad.stdout));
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
  mkdirSync(join(app,"dist"));
  writeFileSync(join(app,"dist","sample.txt"),"evidence");
  const tools = join(root,"tools.json");
  writeFileSync(tools,JSON.stringify({version:1,tools:[{id:"go",argv:["go","version"],cwd:".",timeoutMs:5000}]}));
  const evidence = ["--input","go.mod","--input","mach.config.json","--artifact","dist/sample.txt","--tools",tools];
  assert.equal(invoke("verify",...flags,...evidence).status,2);
  const issued = invoke("verify",...flags,"--expected-head",head,...evidence);
  assert.equal(issued.status,0,issued.stderr+issued.stdout);
  const receipt = JSON.parse(issued.stdout);
  assert.equal(receipt.head,head);
  assert.deepEqual(receipt.report.gates.map(g=>[g.id,g.status]),[["go-build","passed"],["go-test","passed"]]);
  const file = join(root,"receipt.json");
  writeFileSync(file,issued.stdout);
  assert.equal(receipt.inputs.length,2);
  assert.equal(receipt.artifacts.length,1);
  assert.equal(receipt.tools.versions[0].id,"go");
  const checked = invoke("verify",...flags,"--expected-head",head,"--check-receipt",file,...evidence);
  assert.equal(checked.status,0,checked.stderr+checked.stdout);
  assert.equal(JSON.parse(checked.stdout).status,"verified");
  assert.equal(invoke("verify",...flags,"--expected-head",head,"--check-receipt",file).status,2);
  receipt.report.gates.pop();
  writeFileSync(file,JSON.stringify(receipt));
  assert.equal(invoke("verify",...flags,"--expected-head",head,"--check-receipt",file,...evidence).status,2);
  writeFileSync(join(app,"internal/domain/broken.go"),"package domain\nthis is invalid Go\n");
  assert.equal(invoke("verify",...flags,"--expected-head",head).status,2);
  const bad = invoke("verify",...flags);
  assert.equal(bad.status,1,bad.stderr+bad.stdout);
  assert.equal(JSON.parse(bad.stdout).status,"failed");
});

test("P3b2: generated Go dev streams a real service and terminates its process group", {timeout:150000}, async (t) => {
  const root = mkdtempSync(join(tmpdir(),"mach-dev-go-"));
  t.after(() => rmSync(root,{recursive:true,force:true}));
  const mach = inRepo("scripts/mach.ts");
  const created = run(root,process.execPath,[mach,"create","dev-go","--preset","backend","--lang","go"]);
  assert.equal(created.status,0,created.stderr);
  const app = join(root,"dev-go");
  // Reserve an ephemeral port, then release it before starting the fixture.
  const listener = createServer();
  await new Promise((resolve,reject) => {
    listener.once("error",reject);
    listener.listen(0,"127.0.0.1",resolve);
  });
  const port = listener.address().port;
  await new Promise((resolve,reject) => listener.close(error=>error?reject(error):resolve()));
  const main = join(app,"cmd/server/main.go");
  writeFileSync(main,readFileSync(main,"utf8").replace("127.0.0.1:8080","127.0.0.1:"+port));
  const child = spawn(process.execPath,[mach,"dev","--root",app,"--lang","go","--preset","backend"],{
    cwd:root,env:goProofEnv(),stdio:["ignore","pipe","pipe"],
  });
  let stderr = "", stdout = "", finished = false;
  child.stderr.on("data",chunk=>{stderr+=chunk;});
  child.stdout.on("data",chunk=>{stdout+=chunk;});
  const closed = new Promise((resolve,reject)=>{
    child.once("error",reject);
    child.once("close",(code,signal)=>{finished=true;resolve({code,signal});});
  });
  t.after(async ()=>{
    if(!finished) child.kill("SIGTERM");
    await closed;
  });
  const url = "http://127.0.0.1:"+port+"/quote?quantity=2";
  const deadline = Date.now()+100000;
  let response;
  while(Date.now()<deadline && !finished){
    try { response=await fetch(url,{signal:AbortSignal.timeout(500)}); break; }
    catch { await new Promise(resolve=>setTimeout(resolve,100)); }
  }
  assert.ok(response,stderr+stdout);
  assert.equal(response.status,200);
  assert.ok(Number.isSafeInteger((await response.json()).totalCents));
  child.kill("SIGTERM");
  assert.deepEqual(await closed,{code:143,signal:null});
  await assert.rejects(fetch(url,{signal:AbortSignal.timeout(1000)}));
  assert.equal(run(root,process.execPath,[mach,"dev","--root",app,"--lang","typescript","--preset","backend"]).status,2);
});
