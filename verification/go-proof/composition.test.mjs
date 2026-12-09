import assert from "node:assert/strict";
import { test } from "node:test";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const example=fileURLToPath(new URL("../../examples/go/backend",import.meta.url));
const cli=fileURLToPath(new URL("../../packages/mach-architect/src/go-cli.mjs",import.meta.url));

test("ARCH-013: native Go checker enforces composed graph and rejects unsupported requirements", (t)=>{
  const tmp=mkdtempSync(join(tmpdir(),"mach-go-compose-"));
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  const root=join(tmp,"service");
  cpSync(example,root,{recursive:true});
  const policy=join(root,"mach.architect.json");
  const base=JSON.parse(readFileSync(policy,"utf8"));
  const permissive={...base,allow:base.layers.flatMap(a=>base.layers.map(b=>({from:a.name,to:b.name})))};
  const compose=(requiredAnalyses=[], extensionPolicy=permissive)=>({
    version:2,base:{policy:base,requiredAnalyses:[]},
    extensions:[{id:"additional-rules",policy:extensionPolicy,requiredAnalyses}]
  });
  const check=(config)=>{
    writeFileSync(policy,JSON.stringify(config));
    const result=spawnSync(process.execPath,[cli,"--root",root,"--policy",policy],{encoding:"utf8",timeout:60000});
    assert.ifError(result.error);
    return result;
  };
  const clean=check(compose());
  assert.equal(clean.status,0,clean.stderr);
  assert.deepEqual(JSON.parse(clean.stdout).diagnostics,[]);
  const unsupported=check(compose(["all-build-variants"]));
  assert.equal(unsupported.status,2,unsupported.stderr);
  assert.match(unsupported.stderr,/Required analysis all-build-variants is unsupported/);
  assert.equal(unsupported.stdout,"");
  const pure={...permissive,layers:permissive.layers.map(x=>x.name==="domain"?{...x,pure:true}:x)};
  const pureFailure=check(compose([],pure));
  assert.equal(pureFailure.status,2,pureFailure.stderr);
  assert.match(pureFailure.stderr,/Required analysis typescript-purity-heuristics is unsupported/);
  writeFileSync(join(root,"internal/domain/bad.go"),'package domain\nimport _ "example.com/mach/go-backend/internal/infrastructure"\n');
  const bad=check(compose());
  assert.equal(bad.status,1,bad.stderr);
  assert.deepEqual(JSON.parse(bad.stdout).diagnostics.map(x=>x.code),["ARCH-001"]);
});
