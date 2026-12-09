import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync, rmSync, existsSync, symlinkSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import ts from "../../languages/typescript/adapter/manifest.json" with { type: "json" };
import { inspectDoctor, createLanguageRegistry } from "../../packages/preset-sdk/src/index.ts";
import { builtInLanguages } from "../../packages/create-mach/src/wiring.ts";

const backend = {preset:"backend"};
const observe = (stdout) => ({status:"observed",stdout});
const fixture = (t) => {
  const dir=mkdtempSync(join(tmpdir(),"mach-doctor-test-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const root=join(dir,"project"), outside=join(dir,"trusted"), inside=join(root,"bin");
  for (const path of [root,outside,inside]) mkdirSync(path);
  return {dir,root,outside,inside};
};
const cli=fileURLToPath(new URL("../../packages/create-mach/src/entrypoints/doctor.ts",import.meta.url));
const invoke=(root,args=[],env={})=>spawnSync(process.execPath,[cli,"--root",root,"--preset","backend",...args],{
  cwd:root,encoding:"utf8",timeout:20000,env:{...process.env,...env},
});

test("LANG-002b: doctor uses manifest constraints and numeric version comparisons",()=>{
  const called=[];
  const report=inspectDoctor(builtInLanguages,backend,id=>{
    called.push(id);
    return observe(id==="bun"?"1.4.5\n":"v24.10.0\n");
  });
  assert.equal(report.status,"ready");
  assert.deepEqual(called,["bun","node"]);
  assert.deepEqual(report.checks.map(x=>[x.requirement.id,x.actual,x.status]),[["bun","1.4.5","ready"],["node","24.10.0","ready"]]);
  assert.ok(Object.isFrozen(report)&&Object.isFrozen(report.checks));
  const wrong=inspectDoctor(builtInLanguages,backend,id=>observe(id==="bun"?"1.4.6":"v21.99.9"));
  assert.equal(wrong.status,"not-ready");
  assert.deepEqual(wrong.checks.map(x=>x.status),["incompatible","incompatible"]);
  for (const [version,status] of [["1.27.3","incompatible"],["1.27.4","ready"],["1.30.0","ready"]]) {
    const go=inspectDoctor(builtInLanguages,{...backend,language:"go"},id=>{
      assert.equal(id,"go");
      return observe("go version go"+version+" linux/amd64\n");
    });
    assert.equal(go.checks[0].status,status);
  }
});

test("LANG-002b: missing, malformed, unsupported and failed probes never report ready",()=>{
  for (const status of ["missing","timed-out","probe-error","invalid-output"]) {
    const report=inspectDoctor(builtInLanguages,backend,()=>({status}));
    assert.equal(report.status,"not-ready");
    assert.deepEqual(report.checks.map(x=>x.status),[status,status]);
  }
  for (const text of ["v22.0.0-extra","v22.0.0\nextra","v022.0.0","v22.0.0\n\n","", "v22.0.0 ", "v"+"9".repeat(300)]) {
    const report=inspectDoctor(builtInLanguages,backend,id=>observe(id==="bun"?"1.4.5":text));
    assert.equal(report.checks[1].status,"invalid-output");
  }
  assert.equal(inspectDoctor(builtInLanguages,backend,()=>{throw Error("private");}).status,"not-ready");
  let calls=0;
  const manifest=structuredClone(ts);
  manifest.toolchains.push({id:"unknown-tool",version:"1.0.0",constraint:"minimum"});
  const registry=createLanguageRegistry([{id:"typescript",manifest,planner:{assets(){throw Error("planner");},plan(){throw Error("planner");}}}],"typescript");
  const report=inspectDoctor(registry,backend,id=>{calls++;return observe(id==="bun"?"1.4.5":"v22.0.0");});
  assert.equal(report.status,"not-ready");
  assert.equal(report.checks[2].status,"unsupported-tool");
  assert.equal(calls,2);
  assert.throws(()=>inspectDoctor(registry,{...backend,argv:["sh"]},()=>{calls++;}),{code:"COMMAND_INVALID"});
  assert.equal(calls,2);
});

test("LANG-002b: native doctor excludes project and relative PATH and clears project configuration",t=>{
  const {dir,root,outside,inside}=fixture(t);
  const marker=join(dir,"executed-project-tool");
  const projectTool=join(inside,"bun");
  writeFileSync(projectTool,'#!/bin/sh\n: > '+JSON.stringify(marker)+'\nprintf "1.4.5\\n"\n');
  chmodSync(projectTool,0o700);
  // An external PATH directory containing a symlink into the project is rejected too.
  const linkDir=join(dir,"linked");mkdirSync(linkDir);symlinkSync(projectTool,join(linkDir,"bun"));
  const bun=join(outside,"bun"), node=join(outside,"node");
  // Trusted fixture binaries record whether version probe receives a neutral cwd and env.
  const guard='[ "$#" = 1 ] && [ "$1" = --version ] && [ "$PWD" = "$HOME" ] && [ -z "$NODE_OPTIONS" ] && [ -z "$BUN_OPTIONS" ] && [ -z "$BUN_CONFIG" ] && [ "$GOENV" = off ] || exit 7\n';
  writeFileSync(bun,'#!/bin/sh\n'+guard+'printf "1.4.5\\n"\n');
  writeFileSync(node,'#!/bin/sh\n'+guard+'printf "v22.10.0\\n"\n');
  chmodSync(bun,0o700);chmodSync(node,0o700);
  writeFileSync(join(root,"package.json"),'{"scripts":{"build":"exit 9"}}');
  writeFileSync(join(root,"bunfig.toml"),'preload = ["./evil.js"]');
  // The CLI's own Node launcher must start clean; inject hostile env into doctorProject
  // only after launch, so the test targets the probe boundary, not Node startup.
  const wiring=new URL("../../packages/create-mach/src/wiring.ts",import.meta.url).href;
  const script='import {doctorProject} from '+JSON.stringify(wiring)+'; process.env.NODE_OPTIONS="--require=./evil.js"; process.env.BUN_OPTIONS="evil"; process.env.BUN_CONFIG="evil"; console.log(JSON.stringify(doctorProject(process.argv[1],{preset:"backend"})));';
  const result=spawnSync(process.execPath,["--input-type=module","-e",script,root],{
    cwd:root,encoding:"utf8",timeout:20000,env:{...process.env,PATH:[inside,"bin",".",linkDir,outside].join(delimiter)}
  });
  assert.ifError(result.error);assert.equal(result.status,0,result.stderr);
  assert.equal(JSON.parse(result.stdout).status,"ready");
  assert.equal(existsSync(marker),false);
  const missing=invoke(root,[],{PATH:[inside,"bin",".",linkDir].join(delimiter)});
  assert.equal(missing.status,1,missing.stderr);
  assert.deepEqual(JSON.parse(missing.stdout).checks.map(x=>x.status),["missing","missing"]);
  assert.equal(existsSync(marker),false);
});

test("LANG-002b: native CLI verifies real Node and Bun, rejects unsafe options and roots",t=>{
  const {root}=fixture(t);
  const result=invoke(root);
  assert.ifError(result.error);assert.equal(result.status,0,result.stderr||result.stdout);
  const report=JSON.parse(result.stdout);
  assert.equal(report.status,"ready");
  assert.equal(report.checks[0].actual,"1.4.5");
  for (const args of [["--argv","build"],["--lang","rust"],["--root",root],["--adapter-version","9.0.0"]]) {
    const bad=invoke(root,args);
    assert.equal(bad.status,2,bad.stderr);assert.equal(bad.stdout,"");
  }
  const bad=spawnSync(process.execPath,[cli,"--root",join(root,"absent"),"--preset","backend"],{encoding:"utf8"});
  assert.equal(bad.status,2);
});

test("LANG-002b: native probe failure, excessive output and deadline are not successful",t=>{
  const {root,outside}=fixture(t);
  const node=join(outside,"node"),bun=join(outside,"bun");
  writeFileSync(node,'#!/bin/sh\nprintf "v22.0.0\\n"\n');chmodSync(node,0o700);
  for(const [body,status] of [
    ['exit 7',"probe-error"],
    ['printf "1.4.5\\n"; printf "warning\\n" >&2',"invalid-output"],
    ['i=0; while [ "$i" -lt 5000 ]; do printf x; i=$((i+1)); done',"invalid-output"],
    ['while :; do :; done',"timed-out"],
  ]){
    writeFileSync(bun,'#!/bin/sh\n'+body+'\n');chmodSync(bun,0o700);
    const report=invoke(root,[],{PATH:outside});
    assert.ifError(report.error);assert.equal(report.status,1,report.stderr);
    assert.equal(JSON.parse(report.stdout).checks[0].status,status);
  }
});

test("LANG-002b: Go probe seeds isolated telemetry mode before launching and cleans up scratch",t=>{
  const {dir,root,outside}=fixture(t);
  const scratchParent=join(dir,"scratch");mkdirSync(scratchParent);
  const go=join(outside,"go");
  const config=process.platform==="darwin"?'$HOME/Library/Application Support':'$XDG_CONFIG_HOME';
  const guard='[ "$#" = 1 ] && [ "$1" = version ] && [ "$PWD" = "$HOME" ] && [ "$GOENV" = off ] && [ "$GOTOOLCHAIN" = local ] || exit 7\n';
  // Shell built-ins only: verify the file already exists before returning version.
  writeFileSync(go,'#!/bin/sh\n'+guard+'IFS= read -r mode < "'+config+'/go/telemetry/mode" || [ "$mode" = off ] || exit 8\n[ "$mode" = off ] || exit 9\nprintf "go version go1.27.4 linux/amd64\\n"\n');
  chmodSync(go,0o700);
  const report=invoke(root,["--lang","go"],{PATH:outside,TMPDIR:scratchParent,GOTELEMETRY:"on",XDG_CONFIG_HOME:root});
  assert.ifError(report.error);
  assert.equal(report.status,0,report.stderr||report.stdout);
  assert.equal(JSON.parse(report.stdout).status,"ready");
  assert.deepEqual(readdirSync(scratchParent),[]);
  assert.equal(existsSync(join(root,"go","telemetry")),false);
});
