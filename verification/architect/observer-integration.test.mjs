import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { finding, parseObservationEnvelope } from "../../packages/mach-architect/src/index.ts";
import { evaluateArchitecture, evaluateTypeScriptObservation } from "../../packages/mach-architect/src/domain/architecture-core.ts";
import { observeTypeScript } from "../../languages/typescript/adapter/architect.ts";
import { checkArchitecture, createDeclarativeLayerEvaluator } from "../../packages/mach-architect/src/adapters/node/check.ts";
import { observeGoOutput, evaluateGoGraph, evaluateGoObservation } from "../../languages/go/adapter/go-observer.ts";
import { previewBaseline } from "../../packages/mach-architect/src/domain/baseline.ts";

const config = { version: 1, layers: [{name:"domain",roots:["domain"],pure:true},{name:"infra",roots:["infra"]}], allow:[{from:"infra",to:"domain"}] };
const rules = createDeclarativeLayerEvaluator(config);
const tsManifest = JSON.parse(readFileSync(new URL("../../languages/typescript/adapter/manifest.json", import.meta.url), "utf8"));
const goManifest = JSON.parse(readFileSync(new URL("../../languages/go/adapter/manifest.json", import.meta.url), "utf8"));
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "mach-observation-"));
  t.after(() => rmSync(root,{recursive:true,force:true}));
  const add = (file, text) => {
    const dest = join(root,file);
    mkdirSync(dirname(dest),{recursive:true});
    writeFileSync(dest,text);
  };
  return {root,add};
}

test("ARCH-012: real TS envelope preserves legacy diagnostic order, duplicate occurrences, cycles and baseline", (t) => {
  const {root,add}=fixture(t);
  add("domain/order.ts", 'import "../infra/store.js";\nDate.now();\nimport "../infra/store.js";\nimport "external";\nimport "./missing.js";');
  add("infra/store.ts", 'import "../domain/order.js";');
  const policy = join(root,"policy.json");
  add("policy.json",JSON.stringify(config));
  const observed = observeTypeScript(root,undefined,rules.isPure,finding);
  const envelope = parseObservationEnvelope(observed.envelope);
  assert.equal(envelope.adapter.version, tsManifest.version);
  assert.equal(envelope.adapter.id, tsManifest.architecture.observer);
  assert.deepEqual(envelope.coverage,{
    "dependency-graph":"complete","typescript-import-checks":"complete","typescript-purity-heuristics":"complete",
    "all-test-sources":"unsupported","all-build-variants":"unsupported"
  });
  const legacy = evaluateArchitecture(observed.records,observed.graph,rules,true);
  const integrated = evaluateTypeScriptObservation(JSON.parse(JSON.stringify(envelope)),observed.order,rules,true);
  assert.deepEqual(integrated,legacy);
  assert.deepEqual(checkArchitecture(root,{policy,collectDebt:true}),legacy);
  assert.deepEqual(integrated.diagnostics.map(({code})=>code),["ARCH-001","ARCH-005","ARCH-001","ARCH-002","ARCH-003","ARCH-006"]);
  assert.equal(integrated.debt.length,2);
  assert.deepEqual(previewBaseline(integrated),previewBaseline(legacy));
});

test("ARCH-012: real TS empty source has failed coverage and retains ARCH-000 report", (t)=>{
  const {root}=fixture(t);
  const observed=observeTypeScript(root,undefined,()=>false,finding);
  assert.equal(observed.envelope.coverage["dependency-graph"],"failed");
  const report=checkArchitecture(root);
  assert.deepEqual(report.diagnostics.map(({code})=>code),["ARCH-000"]);
  assert.equal(report.errors.length,1);
  assert.deepEqual(report,evaluateArchitecture(observed.records,observed.graph,null,false));
});

test("ARCH-012: TS precondition rejects invalid coverage, data and order before policy evaluation", (t)=>{
  const {root,add}=fixture(t);
  add("domain/order.ts",'import "../infra/store.js";');
  add("infra/store.ts","export {};");
  const {envelope,order}=observeTypeScript(root,undefined,rules.isPure,finding);
  let inspected=0;
  const spy={...rules,inspectNode(){inspected++;},inspectEdge(){inspected++;}};
  for (const id of ["dependency-graph","typescript-import-checks","typescript-purity-heuristics"]) {
    const bad={...envelope,coverage:{...envelope.coverage,[id]:"partial"}};
    assert.throws(()=>evaluateTypeScriptObservation(bad,order,spy,false));
  }
  const unsupported={...envelope,supportedAnalyses:envelope.supportedAnalyses.filter(id=>id!=="typescript-purity-heuristics"),coverage:{...envelope.coverage,"typescript-purity-heuristics":"unsupported"}};
  assert.throws(()=>evaluateTypeScriptObservation(unsupported,order,spy,false),/Required analysis/);
  assert.throws(()=>evaluateTypeScriptObservation({...envelope,schemaVersion:2},order,spy,false),/Invalid observation contract/);
  assert.throws(()=>evaluateTypeScriptObservation(envelope,order.filter(kind=>kind!=="dependency"),spy,false),/omitted entries/);
  assert.throws(()=>evaluateTypeScriptObservation(envelope,[...order,"dependency"],spy,false),/excess dependency/);
  assert.throws(()=>evaluateTypeScriptObservation(envelope,[...order,"unknown"],spy,false),/unknown kind/);
  assert.equal(inspected,0);
});

test("ARCH-012: Go discovery envelope and evaluation retain package policy, reject unsupported/partial graph and diagnostics cannot disappear", ()=>{
  const root="/repo";
  const pkg=(name,imports)=>({Module:{Main:true,Path:"example.test/project",Dir:root},ImportPath:"example.test/project/"+name,Dir:root+"/"+name,Imports:imports});
  const io={realpath:path=>path,localChild:(_root,dir)=>dir.slice(root.length+1)};
  const output=[pkg("infra",[]),pkg("domain",["example.test/project/infra"])].map(x=>JSON.stringify(x)).join("\n");
  const observed=observeGoOutput(root,output,io);
  const envelope=parseObservationEnvelope(observed.envelope);
  assert.equal(envelope.adapter.version,goManifest.version);
  assert.equal(envelope.adapter.id,goManifest.architecture.observer);
  assert.equal(envelope.coverage["typescript-purity-heuristics"],"unsupported");
  assert.equal(envelope.coverage["all-build-variants"],"unsupported");
  const report=evaluateGoObservation(rules,JSON.parse(JSON.stringify(envelope)));
  assert.deepEqual(report,evaluateGoGraph(rules,observed.nodes,observed.observations));
  assert.deepEqual(report.diagnostics.map(({code})=>code),["ARCH-001"]);
  const diagnostic=finding("ARCH-003","discovery finding","domain");
  assert.deepEqual(evaluateGoObservation(rules,{...envelope,diagnostics:[diagnostic]}).diagnostics,[diagnostic,...report.diagnostics]);
  let inspected=0;
  const spy={...rules,inspectNode(){inspected++;},inspectEdge(){inspected++;}};
  for(const status of ["partial","failed"]) assert.throws(()=>evaluateGoObservation(spy,{...envelope,coverage:{...envelope.coverage,"dependency-graph":status}}),/Required analysis/);
  assert.throws(()=>evaluateGoObservation(spy,{...envelope,supportedAnalyses:[],coverage:{...envelope.coverage,"dependency-graph":"unsupported"}}),/Invalid observation contract/);
  assert.throws(()=>evaluateGoObservation(spy,{...envelope,edges:[{...envelope.edges[0],to:{kind:"package",path:"absent"}}]}),/dangling/);
  assert.equal(inspected,0);
  assert.throws(()=>observeGoOutput(root,"",io),/No Go packages/);
  assert.throws(()=>observeGoOutput(root,JSON.stringify(pkg("domain",["example.test/project/infra"])),io),/not in discovered inventory/);
});
