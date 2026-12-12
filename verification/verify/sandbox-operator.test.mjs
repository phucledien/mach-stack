import assert from "node:assert/strict";
import { test } from "node:test";
import { sandbox, sandboxTarget, checkPolicy, mergePolicy, protectedInputs, approvedBlobs, assertSandboxArgs, exactPermissions, isGitHubBearer } from "../../scripts/sandbox-operator-config.ts";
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
