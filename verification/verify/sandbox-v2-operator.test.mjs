import assert from "node:assert/strict";
import {test} from "node:test";
import {parseV2PreparationArgs, v2PreparationPlan, observedPositiveSeed, seedBlobs, seedReference, assertSeedInventory, plannedStages} from "../../scripts/sandbox-v2-operator-config.ts";
import {runSandboxV2Preparation} from "../../scripts/sandbox-v2-operator.ts";

test("v2 offline preparation reports verification controls but never dispatches a live stage",()=>{
  const plan=runSandboxV2Preparation(["plan"]);
  assert.deepEqual(plan,v2PreparationPlan());
  assert.equal(plan.approvedTargetCount,3);assert.equal(plan.liveStagesEnabled,true);
  assert.equal(plan.productionActivation,false);assert.equal(plan.publicationEnabled,false);assert.equal(plan.mergeEnabled,false);
  assert.deepEqual(plan.approvedControlStages,[
    {caseId:"positive-control",stages:["preflight","verify"]},
    {caseId:"negative-control",stages:["preflight","verify"]},
  ]);
  assert.deepEqual(plan.compiledPositiveStages,["preflight","verify","publish","worker-probe","merge","revoke"]);
  assert.equal(plan.requiresSeparateStageReceipts,true);
  assert.equal(plan.observedPositiveSeed.repositoryId,1493816260);
  assert.equal(observedPositiveSeed.baseTree,seedReference.baseTree);
  assert.equal(observedPositiveSeed.protectedAtObservation,false);
  assert.ok(plan.missing.length>0);
  for(const stage of [...plannedStages,"exercise","resume","reconcile-stale","activate","production"]){
    assert.throws(()=>runSandboxV2Preparation([stage,"/not/a/repository"]),/live stages are disabled/);
  }
  for(const args of [[],["plan","extra"],["inspect-seed","relative"],["inspect-seed","/tmp\0x"],["inspect-seed","/tmp","other"]])
    assert.throws(()=>parseV2PreparationArgs(args));
});
test("historical source seed is exact and not an approved v2 target",()=>{
  assert.equal(seedReference.baseTree,"754d05b32882e86637fa3d406d408f74c3d73604");
  const entries=Object.entries(seedBlobs).map(([path,sha])=>({path,sha,mode:"100644"}));
  assert.equal(entries.length,12);
  assert.doesNotThrow(()=>assertSeedInventory(entries));
  for(const change of [
    list=>list.pop(),list=>list.push({...list[0]}),list=>{list[0].sha="0".repeat(40);},
    list=>{list[0].mode="120000";},list=>{list[0].path="another";},
    list=>{list[0]=list[1];},list=>{list[0].extra=true;},
  ]){const list=structuredClone(entries);change(list);assert.throws(()=>assertSeedInventory(list));}
});
