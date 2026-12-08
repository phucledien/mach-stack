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
    edges:[{from:"app/main.ts",to:"modules/notes/index.ts"}],errors:[],diagnostics:[],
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

test("configured aliases, type-only imports and barrel exports retain architectural boundaries", (t)=>{
  const root = mkdtempSync(join(tmpdir(),"alias-architecture-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const add=(file,content)=>{
    const path=join(root,file);
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,content);
  };
  add("tsconfig.json",JSON.stringify({compilerOptions:{module:"NodeNext",moduleResolution:"NodeNext",paths:{"@/*":["./src/*"]}},include:["src/**/*.ts"]}));
  add("src/modules/notes/index.ts","export type Note = string;");
  add("src/app/main.ts","import type { Note } from '@/modules/notes/index';\nexport type Used = Note;");
  const run=()=>spawnSync(process.execPath,[cli,"check","--root","src","--tsconfig","tsconfig.json","--format","json"],{cwd:root,encoding:"utf8"});
  const pass=run();
  assert.equal(pass.status,0,pass.stderr);
  assert.deepEqual(JSON.parse(pass.stdout).edges,[{from:"app/main.ts",to:"modules/notes/index.ts"}]);
  add("src/platform/adapter.ts","export type Thing = string;");
  add("src/modules/notes/domain/state.ts","\nexport type {Thing} from '@/platform/adapter';");
  const fail=run();
  assert.equal(fail.status,1,fail.stderr);
  assert.deepEqual(JSON.parse(fail.stdout).diagnostics,[{
    code:"ARCH-001",message:"modules/notes/domain/state.ts -> platform/adapter.ts: forbidden dependency",
    file:"modules/notes/domain/state.ts",line:2,column:1,
  }]);
});
