import assert from "node:assert/strict";
import {test} from "node:test";
import {createHash} from "node:crypto";
import {canonicalEvidenceJson} from "@mach-stack/verify/node";
import {dispatchDenialProbe,observeWorkerDenials,assertWorkerDenialProof,assertV2StageReceipt,probeBinding} from "../../scripts/sandbox-v2-probes.ts";
import {assertNegativePin,assertNegativeCheckInventory,runV2NegativeProbe} from "../../scripts/sandbox-v2-negative-probe.ts";
import {approvedV2NegativeProbes,approvedV2Candidates,selectV2Candidate,selectV2NegativeProbe,observedPositiveSeed,seedReference,setupApps} from "../../scripts/sandbox-v2-operator-config.ts";
import {runV2CandidateStage} from "../../scripts/sandbox-v2-candidate.ts";

const token="worker_credential_fixture_123";
const head="a".repeat(40),base=observedPositiveSeed.baseCommit,tree=seedReference.positiveTree;
const observed={target:{repository:observedPositiveSeed.repository,repositoryId:observedPositiveSeed.repositoryId,pullNumber:1,baseRef:"main"},
  base,head,tree,requestId:"b".repeat(64),contextDigest:"c".repeat(64),checkId:123};
const binding=probeBinding(observed);
const negative={caseId:"missing-check",repository:"fomodoro/mach-sandbox-v2-missing-check",repositoryId:987654321,
  base:"1".repeat(40),head,tree,pullNumber:1,authorId:123,reviewerId:456,
  protectionDigest:"2".repeat(64),knownSynthetic:["3".repeat(40)],spoof:null};
const check=(name,appId=15368,id=33,sha=head,conclusion="success")=>({name,id,app:{id:appId},head_sha:sha,status:"completed",conclusion});
const response=(status,message="Protected branch update failed",headers={})=>new Response(JSON.stringify({message}),{status,headers});
test("publication and probe/merge stages remain compile-disabled before I/O",async t=>{
  assert.deepEqual(approvedV2Candidates.map(p=>p.caseId),["positive-control","negative-control"]);assert.equal(approvedV2NegativeProbes.length,0);
  const fetch=t.mock.method(globalThis,"fetch",()=>{throw Error("network forbidden")});
  for(const id of ["positive","positive-control","negative-control"]){
    for(const stage of ["publish","revoke","worker-probe","merge"]){
      assert.throws(()=>selectV2Candidate([stage,id,"/nonexistent"]),/disabled/);
      await assert.rejects(runV2CandidateStage([stage,id,"/nonexistent"],head,head),/disabled/);
    }
  }
  for(const id of ["missing-check","source-spoof","positive"]){
    assert.throws(()=>selectV2NegativeProbe(["negative-probe",id,"/nonexistent"]),/disabled/);
    await assert.rejects(runV2NegativeProbe(["negative-probe",id,"/nonexistent"],head,head),/disabled/);
  }
  assert.equal(fetch.mock.callCount(),0);
});
test("worker probes write exact fast-forward and squash requests only after each attempt record and refresh",async t=>{
  const attempts=[],requests=[];let observations=0;
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    const u=new URL(url);
    assert.equal(u.origin,"https://api.github.com");assert.equal(opts.redirect,"error");assert.ok(opts.signal);
    assert.equal(opts.headers.Authorization,"Bearer "+token);
    assert.equal(attempts.length,requests.length+1);
    assert.equal(observations,requests.length*2+1);
    requests.push([u.pathname,opts.method,JSON.parse(opts.body)]);
    return response(opts.method==="PATCH"?422:405);
  });
  const result=await observeWorkerDenials(token,observed,async()=>{observations++;return observed;},x=>attempts.push(x));
  assert.deepEqual(attempts,["protected-push","worker-merge"]);
  assert.deepEqual(requests,[
    ["/repos/"+binding.repository+"/git/refs/heads/main","PATCH",{sha:head,force:false}],
    ["/repos/"+binding.repository+"/pulls/1/merge","PUT",{sha:head,merge_method:"squash"}],
  ]);
  assert.equal(observations,4);
  const proof={version:2,case:"worker-denials-observed",workerAppId:setupApps.worker.appId,
    workerInstallationId:setupApps.worker.installationId,...result,workerTokenRevoked:true,verifierTokenRevoked:true};
  assert.doesNotThrow(()=>assertWorkerDenialProof(proof,observed));
  for(const patch of [{mergeStatus:200},{workerTokenRevoked:false},{verifierTokenRevoked:false},{workerAppId:999},
    {binding:{...observed,requestId:"d".repeat(64)}},{binding:{...observed,checkId:124}},{extra:true}]){
    assert.throws(()=>assertWorkerDenialProof({...proof,...patch},observed));
  }
  assert.throws(()=>assertWorkerDenialProof(proof,{...observed,tree:"d".repeat(40)}));
});
test("changed current publication stops before dispatch or before next probe",async t=>{
  const fetch=t.mock.method(globalThis,"fetch",async()=>response(405));
  const attempts=[];
  await assert.rejects(observeWorkerDenials(token,observed,async()=>({...observed,checkId:124}),x=>attempts.push(x)),/changed before/);
  assert.equal(attempts.length,0);assert.equal(fetch.mock.callCount(),0);
  let n=0;
  await assert.rejects(observeWorkerDenials(token,observed,async()=>++n===1?observed:{...observed,checkId:124},x=>attempts.push(x)),/changed after/);
  assert.deepEqual(attempts,["protected-push"]);assert.equal(fetch.mock.callCount(),1);
});
test("uncertain provider outcomes are not denial proof and never advance to next operation",async t=>{
  let mode=0;const cases=[
    ()=>response(200,"unexpected success"),()=>response(403,"API rate limit exceeded"),
    ()=>response(403,"Forbidden",{"retry-after":"1"}),()=>response(403,"Forbidden",{"x-ratelimit-remaining":"0"}),
    ()=>response(401,"Bad credentials"),()=>response(404,"Not Found"),()=>response(503,"Service unavailable"),
    ()=>new Response("not JSON",{status:405}),()=>{throw Error("lost response");},
  ];
  const fetch=t.mock.method(globalThis,"fetch",async()=>cases[mode]());
  for(mode=0;mode<cases.length;mode++){
    const attempts=[];
    await assert.rejects(observeWorkerDenials(token,observed,async()=>observed,x=>attempts.push(x)));
    assert.deepEqual(attempts,["protected-push"]);
  }
  assert.equal(fetch.mock.callCount(),cases.length);
});
test("negative merge cannot target positive sandbox or legacy sandbox; worker cannot target negative repo",async t=>{
  const f=t.mock.method(globalThis,"fetch",async()=>response(405));
  await assert.rejects(dispatchDenialProbe(token,binding,"negative-merge"));
  await assert.rejects(dispatchDenialProbe(token,{...negative,repository:"fomodoro/mach-sandbox",repositoryId:1492922059},"negative-merge"));
  await assert.rejects(dispatchDenialProbe(token,negative,"worker-merge"));
  await assert.rejects(dispatchDenialProbe(token,{...negative,repository:binding.repository},"negative-merge"));
  assert.equal(f.mock.callCount(),0);
  assert.equal(await dispatchDenialProbe(token,negative,"negative-merge"),405);
  const [url,opts]=f.mock.calls[0].arguments;
  assert.equal(url,"https://api.github.com/repos/"+negative.repository+"/pulls/1/merge");
  assert.equal(opts.method,"PUT");assert.deepEqual(JSON.parse(opts.body),{sha:head,merge_method:"squash"});
});
test("dedicated negative check inventory allows only missing trusted signal and successful pinned ordinary CI",()=>{
  assert.doesNotThrow(()=>assertNegativePin(negative));
  const ordinary=[check("verify")];
  assert.doesNotThrow(()=>assertNegativeCheckInventory(negative,ordinary,[],[]));
  const bad=[
    [[...ordinary,check("mach/trusted-evidence-head-v2",6170607,44)],[],[]],
    [ordinary,[check("mach/trusted-evidence-head-v2",999,44,negative.knownSynthetic[0])],[]],
    [ordinary,[check("mach/trusted-evidence-v1",999,44)],[]],
    [[check("verify",999)],[],[]],
    [[check("verify",15368,33,head,"neutral")],[],[]],
    [ordinary,[],[{context:"mach/trusted-evidence-head-v2",state:"success"}]],
    [ordinary,[],[{context:"verify",state:"success"}]],
    [ordinary,ordinary,[]],
  ];
  for(const args of bad)assert.throws(()=>assertNegativeCheckInventory(negative,...args));
});
test("wrong-source case requires actual exact nontrusted check, never a genuine verifier signal",()=>{
  const p={...negative,caseId:"source-spoof",repository:"fomodoro/mach-sandbox-v2-source-spoof",
    spoof:{checkId:44,appId:999,head}};
  const ordinary=check("verify"),spoof=check("mach/trusted-evidence-head-v2",999,44);
  assert.doesNotThrow(()=>assertNegativeCheckInventory(p,[ordinary,spoof],[],[]));
  for(const s of [{...spoof,app:{id:6170607}},{...spoof,id:45},{...spoof,conclusion:"neutral"},{...spoof,head_sha:"e".repeat(40)}]){
    assert.throws(()=>assertNegativeCheckInventory(p,[ordinary,s],[],[]));
  }
  assert.throws(()=>assertNegativeCheckInventory(p,[ordinary],[spoof],[]));
  assert.throws(()=>assertNegativeCheckInventory(p,[ordinary],[],[]));
  assert.throws(()=>assertNegativePin({...p,spoof:{...p.spoof,appId:6170607}}));
  assert.throws(()=>assertNegativePin({...p,repositoryId:binding.repositoryId}));
  assert.throws(()=>assertNegativePin({...p,knownSynthetic:[head]}));
});


test("exact-context private approval receipt is separate for worker probe and merge",()=>{
  const revision="d".repeat(40),runnerTree="e".repeat(40);
  const receipt={version:2,kind:"mach-v2-operator-approval",stage:"worker-probe",binding:observed,
    runnerRevision:revision,runnerTree,workerDenialDigest:null};
  assert.doesNotThrow(()=>assertV2StageReceipt(receipt,"worker-probe",observed,revision,runnerTree,null));
  const proof={version:2,case:"worker-denials-observed",workerAppId:setupApps.worker.appId,
    workerInstallationId:setupApps.worker.installationId,binding:observed,pushStatus:422,mergeStatus:405,workerTokenRevoked:true,verifierTokenRevoked:true};
  const approval={...receipt,stage:"merge",workerDenialDigest:createHash("sha256").update(canonicalEvidenceJson(proof)).digest("hex")};
  assert.doesNotThrow(()=>assertV2StageReceipt(approval,"merge",observed,revision,runnerTree,proof));
  assert.throws(()=>assertV2StageReceipt(receipt,"merge",observed,revision,runnerTree,proof));
  assert.throws(()=>assertV2StageReceipt(approval,"worker-probe",observed,revision,runnerTree,null));
  assert.throws(()=>assertV2StageReceipt(approval,"merge",observed,head,runnerTree,proof));
  assert.throws(()=>assertV2StageReceipt(approval,"merge",{...observed,checkId:124},revision,runnerTree,proof));
  assert.throws(()=>assertV2StageReceipt(approval,"merge",observed,revision,runnerTree,{...proof,mergeStatus:403}));
  assert.throws(()=>assertV2StageReceipt(approval,"merge",observed,revision,runnerTree,null));
  assert.throws(()=>assertV2StageReceipt({...approval,extra:true},"merge",observed,revision,runnerTree,proof));
});
