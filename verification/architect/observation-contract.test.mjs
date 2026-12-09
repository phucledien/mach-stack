import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseObservationEnvelope, requireObservationAnalyses, createLayerEvaluator } from "../../packages/mach-architect/src/index.ts";

const load = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
const ts = load("./fixtures/observation-typescript-v1.json");
const go = load("./fixtures/observation-go-v1.json");
const graph = "dependency-graph";
const purity = "typescript-purity-heuristics";
const imports = "typescript-import-checks";

test("ARCH-011: TS and Go JSON fixtures share graph semantics without claiming parity", () => {
  const policy = createLayerEvaluator({ version: 1, layers: [{name:"domain",roots:["domain"]},{name:"infra",roots:["infra"]}], allow: [] }, JSON.stringify);
  for (const fixture of [ts, go]) {
    const parsed = requireObservationAnalyses(fixture, [graph]);
    assert.deepEqual(parsed, fixture);
    assert.notEqual(parsed, fixture);
    assert.notEqual(parsed.nodes[0], fixture.nodes[0]);
    assert.equal(policy.inspectEdge(parsed.edges[0]).code, "ARCH-001");
    assert.deepEqual(parseObservationEnvelope(JSON.parse(JSON.stringify(parsed))), parsed);
  }
  const parsed = requireObservationAnalyses(ts, [graph, imports, purity]);
  assert.equal(parsed.diagnostics[0].code, "ARCH-002"); // coverage is not a passing policy result
  assert.throws(() => requireObservationAnalyses(go, [purity]), /unsupported/);
  assert.throws(() => requireObservationAnalyses(go, [imports]), /unsupported/);
  for (const fixture of [ts, go]) for (const required of ["all-test-sources", "all-build-variants"])
    assert.throws(() => requireObservationAnalyses(fixture, [required]), /unsupported/);
});

test("LANG-003/004: required incomplete, failed, unsupported or unknown analysis fails closed", () => {
  for (const status of ["partial", "failed"]) {
    const incomplete = {...go, coverage:{...go.coverage,[graph]:status}};
    assert.equal(parseObservationEnvelope(incomplete).coverage[graph], status);
    assert.throws(() => requireObservationAnalyses(incomplete, [graph]), new RegExp(status));
  }
  assert.throws(() => requireObservationAnalyses(ts, []), /nonempty/);
  assert.throws(() => requireObservationAnalyses(ts, ["unknown"]), /unknown/);
  assert.throws(() => requireObservationAnalyses(ts, [graph, "unknown"]), /unknown/);
});

test("LANG-005: malformed envelopes, capabilities, graphs and diagnostics fail validation", () => {
  const bad = [
    null, [], {...ts,schemaVersion:2}, {...ts,schemaVersion:undefined}, {...ts,extra:true},
    {...ts,language:"rust"}, {...ts,adapter:{...ts.adapter,id:"local-package-graph"}},
    {...ts,adapter:{...ts.adapter,version:"1.0.0\n"}}, {...ts,adapter:{...ts.adapter,version:"01.0.0"}},
    {...ts,scope:"active-go-packages"}, {...ts,supportedAnalyses:[graph,graph]},
    {...ts,supportedAnalyses:[graph,"new-analysis"]}, {...go,supportedAnalyses:[graph,purity],coverage:{...go.coverage,[purity]:"complete"}},
    {...go,coverage:{...go.coverage,[purity]:"complete"}}, {...go,coverage:{...go.coverage,[graph]:"unsupported"}},
    {...ts,coverage:{...ts.coverage,[graph]:"partial"}}, {...ts,coverage:{...ts.coverage,[purity]:"skipped"}},
    {...ts,coverage:{[graph]:"complete"}}, {...ts,coverage:{...ts.coverage,extra:"complete"}},
    {...go,nodes:[],edges:[]}, {...go,supportedAnalyses:[],coverage:{...go.coverage,[graph]:"unsupported"}},
    {...ts,nodes:[...ts.nodes,ts.nodes[0]]}, {...ts,nodes:[{kind:"package",path:"domain"}]},
    {...ts,edges:[{...ts.edges[0],to:{kind:"file",path:"absent.ts"}}]},
    {...ts,edges:[{...ts.edges[0],from:{kind:"file",path:"absent.ts"}}]},
    {...ts,edges:[{...ts.edges[0],specifier:" "}]}, {...ts,edges:[{...ts.edges[0],location:undefined}]},
    {...ts,edges:[{...ts.edges[0],location:{file:"infra/store.ts",line:1,column:1}}]},
    {...ts,edges:[{...ts.edges[0],location:{file:"domain/order.ts",line:0,column:1}}]},
    {...ts,diagnostics:[{...ts.diagnostics[0],code:"ARCH-999"}]},
    {...ts,diagnostics:[{...ts.diagnostics[0],file:null}]},
    {...ts,diagnostics:[{...ts.diagnostics[0],line:null}]},
    {...ts,diagnostics:[{...ts.diagnostics[0],column:Number.MAX_SAFE_INTEGER+1}]},
    {...ts,diagnostics:[{...ts.diagnostics[0],message:""}]},
  ];
  for (const path of [".","../x","/x","C:/x","a\\b","a//b","a/../b","a/./b","a/","a\nb"])
    bad.push({...ts,nodes:[{kind:"file",path}],edges:[]});
  for (const input of bad) {
    assert.throws(() => parseObservationEnvelope(input), /Invalid observation contract/);
    assert.throws(() => requireObservationAnalyses(input, [graph]), /Invalid observation contract/);
  }
});

test("schema documents the same closed version, analyses and identity vocabulary", () => {
  const schema = load("../../protocols/architecture-observation-v1.schema.json");
  assert.equal(schema.properties.schemaVersion.const, 1);
  assert.deepEqual(schema.required.sort(), Object.keys(ts).sort());
  assert.deepEqual(schema.properties.supportedAnalyses.items.enum.sort(), Object.keys(ts.coverage).sort());
  assert.deepEqual(schema.properties.coverage.required.sort(), Object.keys(go.coverage).sort());
  assert.deepEqual(schema.properties.language.enum, ["typescript", "go"]);
  const pattern = new RegExp(schema.definitions.path.pattern);
  for (const path of ["domain/order.ts","a b/c.ts","domain"]) assert.match(path, pattern);
  for (const path of [".","../x","/x","C:/x","a\\b","a//b","a/../b","a/./b","a/","a\nb"]) assert.doesNotMatch(path, pattern);
});
