import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "../../languages/typescript/adapter/manifest.json" with { type: "json" };
import go from "../../languages/go/adapter/manifest.json" with { type: "json" };
import { builtInLanguages } from "../../packages/create-mach/src/wiring.ts";
import { createLanguageRegistry, resolveNativeCommandPlan, validateNativeCommandPlan } from "../../packages/preset-sdk/src/index.ts";
import { planProject } from "../../packages/create-mach/src/generate.mjs";

const registration = (manifest) => ({id:manifest.id,manifest,planner:{
  assets(){throw new Error("must not invoke planner");},
  plan(){throw new Error("must not invoke planner");},
}});
const resolve = (selection,command) => resolveNativeCommandPlan(builtInLanguages,selection,command);
const validate = (plan) => validateNativeCommandPlan(builtInLanguages,plan);
const backend={preset:"backend"};

test("LANG-002a: built-in plans match declared native commands and actual generated artifacts",()=>{
  for (const manifest of [ts,go]) {
    const selection={...backend,language:manifest.id,adapterVersion:manifest.version};
    const files=planProject("command-contract","backend",manifest.id);
    for (const [command,argv] of Object.entries(manifest.presets[0].commands)) {
      const plan=resolve(selection,command);
      assert.equal(plan.schemaVersion,1);
      assert.equal(plan.language,manifest.id);
      assert.equal(plan.adapterVersion,manifest.version);
      assert.deepEqual(plan.preset,{id:"backend",version:"1.0.0"});
      assert.deepEqual(plan.argv,argv);
      assert.equal(plan.cwd,".");
      assert.equal(plan.shell,false);
      assert.equal(plan.timeoutMs,command==="dev"?null:120000);
      assert.deepEqual(plan.prerequisites,[...manifest.toolchains].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0));
      assert.deepEqual(validate(JSON.parse(JSON.stringify(plan))),plan);
      if(manifest.id==="typescript"){
        const pkg=JSON.parse(files.get("package.json"));
        if(command!=="setup")assert.ok(Object.hasOwn(pkg.scripts,argv[2]));
      }else if(command==="build"||command==="test"){
        const gate=JSON.parse(files.get("mach.gates.json")).gates.find(g=>g.id==="go-"+command);
        assert.deepEqual(plan.argv,gate.argv);
        assert.equal(plan.cwd,gate.cwd);
      }
    }
  }
  assert.deepEqual(resolve(backend,"build"),resolve({...backend,language:"typescript"},"build"));
});

test("LANG-002a: unsupported commands and invalid selections do not invent fallbacks",()=>{
  for(const [language,command] of [["typescript","dev"],["typescript","fmt"],["go","setup"],["go","fmt"],["go","lint"]])
    assert.throws(()=>resolve({...backend,language},command),{code:"COMMAND_UNSUPPORTED"});
  for(const command of ["deploy","constructor","__proto__",null,["build"]])
    assert.throws(()=>resolve(backend,command),{code:"COMMAND_UNSUPPORTED"});
  for(const selection of [null,[],{}, {...backend,cwd:"../"}, {...backend,argv:["sh"]}, {...backend,language:null}, {...backend,adapterVersion:"latest"}, {...backend,capabilities:"postgres"}, {...backend,capabilities:["x","x"]}])
    assert.throws(()=>resolve(selection,"build"),{code:"COMMAND_INVALID"});
  assert.throws(()=>resolve({...backend,language:"rust"},"build"),{code:"ADAPTER_UNSUPPORTED_LANGUAGE"});
  assert.throws(()=>resolve({...backend,adapterVersion:"9.0.0"},"build"),{code:"ADAPTER_VERSION_MISMATCH"});
  assert.throws(()=>resolve({...backend,capabilities:["postgres"]},"build"),{code:"ADAPTER_UNSUPPORTED_CAPABILITY"});
});

test("LANG-002a: serialized plans are re-derived and reject execution overrides",()=>{
  const plan=resolve(backend,"build");
  for(const patch of [
    {schemaVersion:2},{cwd:"../"},{cwd:"/tmp"},{cwd:"subdir"},{cwd:"C:\\outside"},
    {shell:true},{argv:["sh","-c","echo bypass"]},{argv:["bun","run","demo"]},
    {argv:[...plan.argv,"--extra"]},{argv:["bun","run","build\n"]},
    {timeoutMs:0},{timeoutMs:null},{timeoutMs:120001},
    {preset:{...plan.preset,version:"9.0.0"}},{prerequisites:[]},
    {prerequisites:plan.prerequisites.map(x=>({...x,version:"0.0.0"}))},
    {prerequisites:[...plan.prerequisites].reverse()},
  ]) assert.throws(()=>validate({...plan,...patch}));
  assert.throws(()=>validate({...plan,env:{PATH:"/tmp"}}),{code:"COMMAND_INVALID"});
  assert.throws(()=>validate({...plan,preset:{id:"backend",version:"1.0.0",extra:1}}),{code:"COMMAND_INVALID"});
  const reordered=Object.fromEntries(Object.entries(plan).reverse());
  assert.deepEqual(validate(reordered),plan);
});

test("LANG-002a: plans are immutable, deterministic, planner-independent and preserve literal argv",()=>{
  const manifest=structuredClone(ts);
  manifest.presets[0].commands.build=["bun","run","build; literal $HOME && untouched"];
  manifest.presets[0].capabilities=["b","a"];
  const a=createLanguageRegistry([registration(manifest),registration(go)],"typescript");
  const b=createLanguageRegistry([registration(go),registration({...manifest,toolchains:[...manifest.toolchains].reverse()})],"typescript");
  const one=resolveNativeCommandPlan(a,{...backend,capabilities:["b","a"]},"build");
  const two=resolveNativeCommandPlan(b,{...backend,capabilities:["a","b"]},"build");
  assert.deepEqual(one,two);
  assert.equal(one.argv[2],"build; literal $HOME && untouched");
  assert.equal(one.shell,false);
  assert.deepEqual(one.capabilities,["a","b"]);
  for(const value of [one,one.argv,one.preset,one.capabilities,one.prerequisites,...one.prerequisites])
    assert.ok(Object.isFrozen(value));
  assert.throws(()=>one.argv.push("changed"),TypeError);
  manifest.presets[0].commands.build.push("changed");
  assert.deepEqual(resolveNativeCommandPlan(a,{...backend,capabilities:["a","b"]},"build"),one);
});

test("LANG-002a: even declared shell executables are not native command plan heads",()=>{
  const manifest=structuredClone(go);
  manifest.toolchains.push({id:"sh",version:"1.0.0",constraint:"minimum"});
  manifest.presets[0].commands.build=["sh","-c","go build ./..."];
  const registry=createLanguageRegistry([registration(manifest)],"go");
  assert.throws(()=>resolveNativeCommandPlan(registry,backend,"build"),{code:"COMMAND_INVALID"});
});
