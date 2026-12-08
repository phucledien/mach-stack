import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../../packages/mach-architect/src/cli.mjs",import.meta.url));

test("CLI checks an independent source directory and emits a stable graph", (t)=>{
  const root = mkdtempSync(join(tmpdir(),"foreign-architecture-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const src=join(root,"src");
  const add=(file,content)=>{
    const path=join(src,file);
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,content);
  };
  const run=()=>spawnSync(process.execPath,[cli,"check","--root","src","--format","json"],{cwd:root,encoding:"utf8"});
  add("modules/notes/index.ts","export const note = 'example';");
  add("app/main.ts","import { note } from '../modules/notes/index.js'; console.log(note);");
  const good=run();
  assert.equal(good.status,0,good.stderr);
  assert.deepEqual(JSON.parse(good.stdout),{
    files:["app/main.ts","modules/notes/index.ts"],
    edges:[{from:"app/main.ts",to:"modules/notes/index.ts"}],errors:[],
  });
  assert.equal(run().stdout,good.stdout);
  add("modules/notes/domain/bad.ts","import '../../../app/main.js';");
  const bad=run();
  assert.equal(bad.status,1,bad.stderr);
  assert.match(JSON.parse(bad.stdout).errors.join("\n"),/forbidden dependency/);
});

test("CLI distinguishes invalid input from a policy failure",()=>{
  const result=spawnSync(process.execPath,[cli,"check","--root",".", "--format","xml"],{encoding:"utf8"});
  assert.equal(result.status,2);
  assert.match(result.stderr,/Usage:/);
});
