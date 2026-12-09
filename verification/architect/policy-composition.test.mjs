import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createLayerEvaluator, finding } from "../../packages/mach-architect/src/index.ts";
import { createDeclarativeLayerEvaluator, checkArchitecture } from "../../packages/mach-architect/src/adapters/node/check.ts";
import { evaluateArchitecture, evaluateTypeScriptObservation } from "../../packages/mach-architect/src/domain/architecture-core.ts";
import { applyBaselineCore, previewBaseline } from "../../packages/mach-architect/src/domain/baseline.ts";
import { observeTypeScript } from "../../languages/typescript/adapter/architect.ts";
import { evaluateGoObservation } from "../../languages/go/adapter/go-observer.ts";

const graph = "dependency-graph";
const purity = "typescript-purity-heuristics";
const imports = "typescript-import-checks";
const layer = (name, pure = false) => ({name,roots:[name],pure});
const pair = (from,to) => ({from,to});
const single = (allow, pure = false) => ({version:1,layers:[layer("domain",pure),layer("infra")],allow});
const base = single([pair("infra","domain")],true);
const permissive = single([pair("domain","infra"),pair("infra","domain")]);
const strict = single([]);
const extension = (id,policy,requiredAnalyses=[]) => ({id,policy,requiredAnalyses});
const composite = (policy,extensions=[],requiredAnalyses=[]) => ({version:2,base:{policy,requiredAnalyses},extensions});
const file = (path) => ({kind:"file",path});
const edge = (from,to) => ({from:file(from),to:file(to),specifier:"relative"});
const outward = edge("domain/a.ts","infra/b.ts");
const inward = edge("infra/b.ts","domain/a.ts");
const load = (file) => JSON.parse(readFileSync(new URL(file,import.meta.url),"utf8"));
const ts = load("./fixtures/observation-typescript-v1.json");
const go = load("./fixtures/observation-go-v1.json");

test("ARCH-013: conjunction preserves base denials, adds extension denials and cannot turn purity off", () => {
  const original = createLayerEvaluator(base,JSON.stringify);
  const allow = createLayerEvaluator(composite(base,[extension("allow-more",permissive)]),JSON.stringify);
  const deny = createLayerEvaluator(composite(base,[extension("deny-more",strict)]),JSON.stringify);
  assert.equal(original.inspectEdge(outward).code,"ARCH-001");
  assert.equal(allow.inspectEdge(outward).code,"ARCH-001");
  assert.equal(allow.inspectEdge(inward),undefined);
  assert.equal(deny.inspectEdge(inward).code,"ARCH-001");
  assert.equal(allow.isPure(outward.from),true);
  const pureExtension = createLayerEvaluator(composite(permissive,[extension("pure-domain",base)]),JSON.stringify);
  assert.equal(pureExtension.isPure(outward.from),true);
  assert.deepEqual(pureExtension.requiredAnalyses,[graph,purity]);
  const missing = {...strict,layers:[layer("infra")]};
  const unclassified = createLayerEvaluator(composite(base,[extension("missing-domain",missing)]),JSON.stringify);
  assert.equal(unclassified.inspectNode(outward.from).code,"ARCH-007");
  assert.equal(unclassified.inspectEdge(outward).code,"ARCH-007");
});

test("ARCH-013: deterministic member order and fingerprints; v1 fingerprint remains unchanged", () => {
  const a = extension("alpha",strict,[imports,graph]);
  const z = extension("zeta",permissive,[graph]);
  const first = createDeclarativeLayerEvaluator(composite(base,[z,a]));
  const equivalent = {...base,layers:[...base.layers].reverse(),allow:[...base.allow].reverse()};
  const second = createDeclarativeLayerEvaluator(composite(equivalent,[{...a,requiredAnalyses:[graph,imports]},z]));
  assert.equal(first.fingerprint(),second.fingerprint());
  assert.deepEqual(first.inspectEdge(inward),second.inspectEdge(inward));
  assert.deepEqual(first.requiredAnalyses,[graph,imports,purity]);
  assert.notEqual(first.fingerprint(),createDeclarativeLayerEvaluator(composite(base,[a])).fingerprint());
  assert.notEqual(first.fingerprint(),createDeclarativeLayerEvaluator(composite(base,[a,z],["all-test-sources"])).fingerprint());
  const legacy = createLayerEvaluator(base,JSON.stringify);
  assert.equal(legacy.fingerprint(),JSON.stringify({revision:"mach-declarative-layers-v1",roots:[["domain","domain"],["infra","infra"]],layers:[["domain",true,[]],["infra",false,["domain"]]]}));
  assert.notEqual(legacy.fingerprint(),createLayerEvaluator(composite(base),JSON.stringify).fingerprint());
  assert.equal(Object.isFrozen(first.requiredAnalyses),true);
});

test("ARCH-013: invalid policy composition fails closed", () => {
  const valid = composite(base,[extension("storage",strict)]);
  for (const invalid of [
    {...valid,version:3}, {...valid,base:undefined}, {...valid,extensions:undefined}, {...valid,extensions:{}},
    {...valid,override:true}, {...valid,base:{policy:base}}, {...valid,base:{...valid.base,requiredAnalyses:["unknown"]}},
    {...valid,base:{...valid.base,requiredAnalyses:[graph,graph]}}, {...valid,base:{...valid.base,policy:valid}},
    {...valid,extensions:[extension("base",strict)]}, {...valid,extensions:[extension("Bad",strict)]},
    {...valid,extensions:[extension("storage\n",strict)]}, {...valid,extensions:[extension("storage",strict),extension("storage",permissive)]},
    {...valid,extensions:[{id:"storage",policy:strict}]}, {...valid,extensions:[extension("storage",{...strict,allow:[pair("missing","infra")]})]},
    {...valid,extensions:[{...extension("storage",strict),allow:[]}]},
  ]) assert.throws(()=>createLayerEvaluator(invalid,JSON.stringify),/Invalid architecture policy/);
});

test("ARCH-013: required union is enforced on TS and Go, legacy helper cannot skip coverage", () => {
  const order=["unit","unit","dependency","diagnostic"];
  const tsRules=createDeclarativeLayerEvaluator(composite(base,[extension("all-tests",strict,["all-test-sources"])]));
  assert.throws(()=>evaluateTypeScriptObservation(ts,order,tsRules,false),/Required analysis all-test-sources is unsupported/);
  assert.throws(()=>evaluateArchitecture([],new Map(),tsRules,false),/validated observation envelope/);
  const goRules=createDeclarativeLayerEvaluator(composite(single([]),[extension("extra",strict,[imports])]));
  assert.throws(()=>evaluateGoObservation(goRules,go),/Required analysis typescript-import-checks is unsupported/);
  const goPure=createDeclarativeLayerEvaluator(composite(base));
  assert.throws(()=>evaluateGoObservation(goPure,go),/Required analysis typescript-purity-heuristics is unsupported/);
  const noPure=createDeclarativeLayerEvaluator(composite(single([]),[extension("extra",permissive)]));
  assert.ok(evaluateGoObservation(noPure,go).diagnostics.some(({code})=>code==="ARCH-001"));
  const tsDefault=createDeclarativeLayerEvaluator(composite(single([])));
  const partial={...ts,coverage:{...ts.coverage,[purity]:"partial"}};
  assert.throws(()=>evaluateTypeScriptObservation(partial,order,tsDefault,false),/Required analysis typescript-purity-heuristics is partial/);
});

test("ARCH-013: real TS checker enforces composed constraints and binds debt to the full policy", (t) => {
  const root=mkdtempSync(join(tmpdir(),"mach-compose-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const add=(path,content)=>{const dest=join(root,path);mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,content);};
  add("domain/a.ts",'import "../infra/b.js";\nDate.now();');
  add("infra/b.ts","export {};");
  const policy=join(root,"policy.json");
  add("policy.json",JSON.stringify(base));
  const legacy=checkArchitecture(root,{policy,collectDebt:true});
  const oldBaseline=previewBaseline(legacy);
  const config=composite(base,[extension("allow-more",permissive)]);
  add("policy.json",JSON.stringify(config));
  const report=checkArchitecture(root,{policy,collectDebt:true});
  assert.deepEqual(report.diagnostics,legacy.diagnostics);
  assert.deepEqual(report.diagnostics.map(({code})=>code),["ARCH-001","ARCH-005"]);
  assert.throws(()=>applyBaselineCore(report,oldBaseline),/fingerprint differs/);
  const approved=previewBaseline(report);
  assert.deepEqual(applyBaselineCore(report,approved).diagnostics.map(({code})=>code),["ARCH-005"]);
  add("policy.json",JSON.stringify(composite(base,[extension("allow-more",strict)])));
  assert.throws(()=>applyBaselineCore(checkArchitecture(root,{policy,collectDebt:true}),approved),/fingerprint differs/);
  add("policy.json",JSON.stringify(composite(base,[extension("no-domain",{...strict,layers:[layer("infra")]})])));
  const unclassified=checkArchitecture(root,{policy,collectDebt:true});
  assert.ok(unclassified.diagnostics.some(({code})=>code==="ARCH-007"));
  assert.ok(unclassified.debt.every(({index})=>unclassified.diagnostics[index].code==="ARCH-001"));
  const rules=createDeclarativeLayerEvaluator(config);
  const observed=observeTypeScript(root,undefined,rules.isPure,finding);
  assert.deepEqual(evaluateTypeScriptObservation(observed.envelope,observed.order,rules,true),report);
  const cli=new URL("../../packages/mach-architect/src/cli.mjs",import.meta.url);
  add("policy.json",JSON.stringify(composite(base,[extension("coverage",strict,["all-build-variants"])])));
  const failed=spawnSync(process.execPath,[fileURLToPath(cli),"check","--root",root,"--policy",policy,"--format","json"],{encoding:"utf8"});
  assert.equal(failed.status,2,failed.stderr);
  assert.match(failed.stderr,/Required analysis all-build-variants is unsupported/);
  assert.equal(failed.stdout,"");
});
