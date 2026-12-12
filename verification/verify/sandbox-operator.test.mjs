import assert from "node:assert/strict";
import { test } from "node:test";
import { sandbox, sandboxTarget, checkPolicy, mergePolicy, protectedInputs, approvedBlobs, assertSandboxArgs, exactPermissions, isGitHubBearer, confirmedDenial, assertConfirmedDenialLedger, candidateMergeIdentity, stalePublication, staleRevocationExpectation, assertStalePublicationLedger } from "../../scripts/sandbox-operator-config.ts";
import { runSandboxOperator } from "../../scripts/sandbox-operator.ts";

test("sandbox operator pins exact disposable identities and both candidate revisions",()=>{
  assert.equal(sandbox.repository,"fomodoro/mach-sandbox");
  assert.equal(sandbox.repositoryId,1492922059);
  assert.equal(sandbox.base,"68792e0b69b3e4888ee81b021058172b74cb4a2f");
  assert.equal(sandbox.baseTree,"754d05b32882e86637fa3d406d408f74c3d73604");
  assert.deepEqual(sandboxTarget(sandbox.positive),{repository:sandbox.repository,repositoryId:1492922059,pullNumber:1,baseRef:"main"});
  assert.equal(sandbox.positive.head,"d684619b9c7379fb71fb0560d6d61c29330f0372");
  assert.equal(sandbox.positive.tree,"dd5bf08867f65b366f9457bfcf329aa113ff74fd");
  assert.equal(sandbox.positive.merge,"c25cab12f098d33c236f45be27c1b2a08b9d0dae");
  assert.equal(sandboxTarget(sandbox.negative).pullNumber,2);
  assert.equal(sandbox.negative.head,"d68c2666d787327ce842b92f4108e3038cf9cbb9");
  assert.equal(sandbox.negative.tree,"a65d84a455f2c91dd53529ebc8d94efc1195085d");
  assert.equal(sandbox.negative.merge,"5a5e1a00ba6345ceffd7f5188870433387c3c70e");
  assert.notEqual(sandbox.reviewerId,sandbox.authorId);
  assert.deepEqual(checkPolicy,{appId:6170607,reviewerIds:[46081290],minimumReviews:1});
  assert.equal(sandbox.verifier.installationId,191740991);
  assert.equal(sandbox.merger.installationId,191749604);
  assert.deepEqual(mergePolicy,{version:1,mode:"disposable-one-shot",mergerAppId:6170959,requiredChecks:[
    {context:"verify",appId:15368},{context:"mach/trusted-evidence-v1",appId:6170607}]});
  for(const item of ["go.mod","go.sum","go.work","mach.architect.json","mach.gates.json",".github","internal/app","specs"]){
    assert.ok(protectedInputs.includes(item));
  }
  assert.ok(!protectedInputs.includes("internal/domain/quote.go"));
  assert.equal(approvedBlobs["internal/app/http_test.go"],"f141b5577394e1bb7e6b7c541c8c903490dbd392");
});
test("operator args reject alternate repository, implicit exercise or relative authority path before any IO",async()=>{
  assert.deepEqual(assertSandboxArgs(["verify","/private/authority"]),{mode:"verify",directory:"/private/authority"});
  assert.deepEqual(assertSandboxArgs(["exercise","/private/authority"]),{mode:"exercise",directory:"/private/authority"});
  assert.deepEqual(assertSandboxArgs(["resume","/private/authority"]),{mode:"resume",directory:"/private/authority"});
  assert.deepEqual(assertSandboxArgs(["reconcile-stale","/private/authority"]),{mode:"reconcile-stale",directory:"/private/authority"});
  for(const args of [[],["exercise"],["verify","relative"],["merge","/tmp"],["exercise","/tmp","another/repo"],["verify","/tmp\0x"]]){
    assert.throws(()=>assertSandboxArgs(args));
    await assert.rejects(runSandboxOperator(args),/Usage/);
  }
});
test("App scope validation requires exact permissions, rejects broadened authority",()=>{
  for(const app of [sandbox.verifier,sandbox.merger]){
    assert.equal(exactPermissions({...app.permissions},app.permissions),true);
    for(const value of [null,[],{}, {...app.permissions,administration:"write"}, {...app.permissions,checks:"read"}]){
      assert.equal(exactPermissions(value,app.permissions),false);
    }
  }
  assert.equal(exactPermissions(sandbox.verifier.permissions,sandbox.merger.permissions),false);
});

test("opaque GitHub bearer accepts legacy and long stateless installation tokens, rejects unsafe headers",()=>{
  const modern="ghs_6170607_"+ "a-b_c".repeat(60)+"."+"x_y-z".repeat(80)+"."+"k-l_m".repeat(100);
  for(const value of ["ghs_"+"a".repeat(36),"github_pat_"+"b".repeat(80),modern]) assert.equal(isGitHubBearer(value),true);
  for(const value of [undefined,null,42,"","short","a".repeat(8193),modern+"\n",modern+"\r",modern+" ",modern+"\t",modern+"\0",modern+",x",modern+"é"]) {
    assert.equal(isGitHubBearer(value),false);
  }
});


function recoveryFixture(){
  const old=confirmedDenial;
  return {
    names:["sandbox-exercise-attempt.json","sandbox-missing-check-proof.json","sandbox-negative-isolated-proof.json"],
    attempt:{version:1,repository:sandbox.repository,verifierRevision:old.verifierRevision,base:sandbox.base,
      head:sandbox.positive.head,tree:sandbox.positive.tree,requestId:old.requestId,protectionDigest:old.protectionDigest,
      image:old.image,verifierAppId:sandbox.verifier.appId,mergerAppId:sandbox.merger.appId,reviewerId:sandbox.reviewerId},
    denial:{case:"missing-trusted-check-provider-probe",status:405,baseBefore:sandbox.base,baseAfter:sandbox.base,
      head:sandbox.positive.head,prOpen:true},
    negative:{case:"negative-isolated",head:sandbox.negative.head,tree:sandbox.negative.tree,evidenceIssued:false,
      image:old.image,verifierRevision:old.verifierRevision,protectionDigest:old.protectionDigest,
      gates:[{id:"go-build",status:"passed",exitCode:0},{id:"go-test",status:"failed",exitCode:1}]},
    image:old.image,digest:old.protectionDigest,
  };
}
const validateRecovery=f=>assertConfirmedDenialLedger(f.names,f.attempt,f.denial,f.negative,f.image,f.digest);
test("one exact settled denial may recover; any extra ledger state, mismatch or ambiguity stops",()=>{
  assert.doesNotThrow(()=>validateRecovery(recoveryFixture()));
  const mutations=[
    f=>f.names.pop(), f=>f.names.push("sandbox-resume-attempt.json"),
    f=>f.names.push("a".repeat(64)+".registered.json"),
    f=>f.names.push("github-1492922059.disposable-merge-attempt.json"),
    f=>f.names.push("sandbox-publication.json"),f=>f.names.push("unexpected"),
    f=>f.denial.status=503,f=>f.denial.status=403,f=>f.denial.baseAfter="a".repeat(40),
    f=>f.denial.prOpen=false,f=>f.attempt.requestId="a".repeat(64),
    f=>f.attempt.verifierRevision="a".repeat(40),f=>f.attempt.mergerAppId=1,
    f=>f.attempt.extra=true,f=>f.negative.evidenceIssued=true,
    f=>f.negative.gates[1].exitCode=0,f=>f.image="sha256:"+"a".repeat(64),
    f=>f.digest="a".repeat(64),
  ];
  for(const mutate of mutations){const f=recoveryFixture();mutate(f);assert.throws(()=>validateRecovery(f),/exact confirmed-denial ledger/);}
});
test("synthetic commit is refreshable only as a distinct validated SHA",()=>{
  assert.equal(candidateMergeIdentity(sandbox.positive.merge,sandbox.positive),sandbox.positive.merge);
  assert.equal(candidateMergeIdentity(confirmedDenial.observedMerge,sandbox.positive),confirmedDenial.observedMerge);
  for(const value of [null,undefined,"short",sandbox.base,sandbox.positive.head,"0".repeat(40),"a".repeat(40)+"\n"]){
    assert.throws(()=>candidateMergeIdentity(value,sandbox.positive));
  }
});


test("stale reconciliation pins published check and permanent attempt identity, never accepts an unrelated claim",()=>{
  const old=stalePublication;
  assert.equal(old.checkId,150576349928);
  assert.equal(old.mergeCommit,"3d3f5597a2f53b0e72d05b0910c871dfa5b1ac5d");
  assert.equal(staleRevocationExpectation().externalId,"mach:"+old.requestId+":"+old.contextDigest);
  const publication={status:"published-at-observation",checkId:old.checkId,mergeCommit:old.mergeCommit,requestId:old.requestId};
  const attempt={version:1,target:sandboxTarget(sandbox.positive),requestId:old.requestId,contextDigest:old.contextDigest,
    base:sandbox.base,head:old.head,tree:sandbox.positive.tree,mergeCommit:old.mergeCommit,checkId:old.checkId};
  assert.doesNotThrow(()=>assertStalePublicationLedger(publication,attempt));
  for(const changed of [{checkId:1},{mergeCommit:"a".repeat(40)},{requestId:"b".repeat(64)},{status:"other"}]){
    assert.throws(()=>assertStalePublicationLedger({...publication,...changed},attempt));
  }
  for(const changed of [{target:{...attempt.target,pullNumber:2}},{contextDigest:"0".repeat(64)},{base:"a".repeat(40)},
    {head:"a".repeat(40)},{tree:"a".repeat(40)},{checkId:1},{extra:true}]){
    assert.throws(()=>assertStalePublicationLedger(publication,{...attempt,...changed}));
  }
});
