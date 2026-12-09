import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("LANG-002b: Go doctor probes pinned native toolchain without loading project go.mod",t=>{
  const root=mkdtempSync(join(tmpdir(),"mach-go-doctor-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  mkdirSync(join(root,"project"));
  const project=join(root,"project");
  const scratch=join(root,"scratch");mkdirSync(scratch);
  writeFileSync(join(project,"go.mod"),"module example.test/untrusted\ngo 99.0.0\ntoolchain go99.0.0\n");
  const cli=fileURLToPath(new URL("../../packages/create-mach/src/entrypoints/doctor.ts",import.meta.url));
  for (let attempt=0;attempt<3;attempt++) {
    const run=spawnSync(process.execPath,[cli,"--root",project,"--preset","backend","--lang","go"],{
      cwd:project,encoding:"utf8",timeout:20000,env:{...process.env,GOTOOLCHAIN:"auto",GOENV:"/not-a-config",GOWORK:"/not-a-workspace",GOTELEMETRY:"on",TMPDIR:scratch}
  });
  assert.ifError(run.error);assert.equal(run.status,0,run.stderr||run.stdout);
  const report=JSON.parse(run.stdout);
  assert.equal(report.status,"ready");
  assert.deepEqual(report.checks.map(x=>[x.requirement.id,x.actual,x.status]),[["go","1.27.4","ready"]]);
  assert.deepEqual(readdirSync(scratch),[]);
  }
});
