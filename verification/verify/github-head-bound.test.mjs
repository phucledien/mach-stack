import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, unlinkSync, symlinkSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerHeadBoundRequest, revalidateHeadBoundAuthorization,
  publishGitHubHeadBoundCheck, revokeGitHubHeadBoundCheck, mergeGitHubHeadBoundCandidate, inspectGitHubHeadBoundPublication } from "../../packages/mach-verify/src/wiring.ts";
import { canonicalEvidenceJson, EVIDENCE_DOMAIN, prepareTrustedEvidence } from "../../packages/mach-verify/src/domain/trusted-evidence.ts";
import { HEAD_BOUND_CHECK_NAME, normalizeHeadBoundPolicy } from "../../packages/mach-verify/src/domain/merge-eligibility.ts";
import { assertHeadBoundGitHubProtection } from "../../packages/mach-verify/src/domain/github-checks.ts";

const linuxTest=(name,fn)=>test(name,{skip:process.platform!=="linux"?"Linux ledger boundary":false},fn);
const sha=value=>createHash("sha256").update(value).digest("hex");
const base="a".repeat(40),head="b".repeat(40),tree="c".repeat(40),merge="d".repeat(40),regenerated="f".repeat(40);
const target={repository:"acme/app",repositoryId:123,pullNumber:42,baseRef:"main"};
const tokens={readToken:"read_credential_fixture_123",checksToken:"checks_credential_fixture_456"};
const name=HEAD_BOUND_CHECK_NAME;
const mergeToken="merger_credential_fixture_567",mergedSha="9".repeat(40);
const mergeTokens={...tokens,mergeToken};
const protection=()=>({
  required_status_checks:{strict:true,contexts:["verify",name],checks:[{context:"verify",app_id:15368},{context:name,app_id:456}]},
  restrictions:{users:[],teams:[],apps:[{id:567}]},block_creations:{enabled:true},lock_branch:{enabled:false},
  enforce_admins:{enabled:true},allow_force_pushes:{enabled:false},allow_deletions:{enabled:false},
  required_pull_request_reviews:{dismiss_stale_reviews:true,require_last_push_approval:true,required_approving_review_count:1},
});
const policyFor=p=>({version:2,protocol:"head-bound-v2",verifierAppId:456,mergerAppId:567,
  reviewerIds:[789],minimumReviews:1,protectionDigest:sha(canonicalEvidenceJson(p)),
  requiredChecks:[{context:"verify",appId:15368},{context:name,appId:456}]});
const repo={id:target.repositoryId,full_name:target.repository,owner:{type:"Organization"},private:false,archived:false};
const contract={version:1,project:target.repository,ownershipPolicy:{version:1,project:target.repository,revision:base,
  rules:[{path:"specs",kind:"tree",owner:"acme/security"}]},
  policyDigest:sha("policy"),requirementsDigest:sha("req"),acceptanceDigest:sha("accept"),
  capabilitiesDigest:sha("none"),image:"sha256:"+sha("image"),profile:"plain-v1",
  requiredManifest:{version:1,gates:[{id:"test",argv:["sh","-c","true"],cwd:".",timeoutMs:1000}]}};
const ordinary=(revision=head,conclusion="success",appId=15368)=>({id:888,name:"verify",head_sha:revision,
  app:{id:appId},status:"completed",conclusion});
const foreign=(revision,checkName=name)=>({id:777,name:checkName,head_sha:revision,app:{id:999},
  status:"completed",conclusion:"success",external_id:"foreign"});
const review={id:1,state:"APPROVED",commit_id:head,user:{id:789,type:"User"}};

async function fixture(t,ttl=120000){
  const root=mkdtempSync(join(tmpdir(),"mach-head-check-"));chmodSync(root,0o700);
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const keys=generateKeyPairSync("ed25519");
  const data={protection:protection(),base,merge,mergeTree:tree,mergeParents:[base,head],reviews:[review],
    rulesets:[],checks:new Map([[head,[ordinary()]]]),statuses:new Map(),appId:456,
    failCreate:false,lostCreate:false,lostSuccess:false,failRevoke:false,lostRevoke:false,afterCreate:undefined,
    afterSuccess:undefined,afterInventory:undefined,mergeStatus:200,lostMerge:false,merged:false,mergedTree:tree,mergedParents:[base],mergedTip:mergedSha,mergedHead:head,afterMerge:undefined,settings:{data:{repository:{databaseId:123,nameWithOwner:"acme/app",
      autoMergeAllowed:false,squashMergeAllowed:true}}}};
  const policy=policyFor(data.protection);
  const {expected,registration}=await registerHeadBoundRequest(root,target,{version:1,project:target.repository,
    base,head,tree,verifierRevision:"e".repeat(40),activeContract:contract,targetContract:structuredClone(contract),
    transitionIdentity:null,approvals:[]},policy,keys.publicKey,ttl);
  const {payload}=prepareTrustedEvidence(expected,sha,sha(keys.publicKey.export({type:"spki",format:"der"})));
  const signed={payload,signature:sign(null,Buffer.from(EVIDENCE_DOMAIN+canonicalEvidenceJson(payload)),keys.privateKey).toString("hex")};
  let authority={expected,publicKey:keys.publicKey,policy};
  let created;
  const mutations=[],calls=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    const u=new URL(url),method=options.method;
    assert.equal(u.origin,"https://api.github.com");
    assert.equal(options.redirect,"error");
    assert.equal(options.headers.Connection,"close");
    assert.ok(options.signal);
    const result=(value,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers});
    calls.push({method,path:u.pathname});
    if(u.pathname==="/graphql"){
      assert.equal(method,"POST");assert.equal(options.headers.Authorization,"Bearer "+tokens.readToken);
      const body=JSON.parse(options.body);assert.match(body.query,/^query MachMergeSettings/);
      assert.deepEqual(body.variables,{owner:"acme",name:"app"});return result(data.settings);
    }
    const prefix="/repos/acme/app";
    assert.ok(u.pathname.startsWith(prefix));
    const route=u.pathname.slice(prefix.length);
    if(method==="GET"){
      const checkRead=route.includes("/check-runs");
      assert.equal(options.headers.Authorization,"Bearer "+(checkRead?tokens.checksToken:tokens.readToken));
      if(route==="")return result(repo);
      if(route==="/rulesets"){
        assert.equal(u.searchParams.get("includes_parents"),"true");
        return result(data.rulesets);
      }
      if(route==="/branches/main/protection")return result(data.protection);
      if(route==="/pulls/42")return result(data.merged?{number:42,state:"closed",merged:true,base:{ref:"main",repo},head:{sha:data.mergedHead,repo},merge_commit_sha:mergedSha}:{number:42,state:"open",draft:false,merged:false,mergeable:true,
        user:{id:999},base:{sha:data.base,ref:"main",repo},head:{sha:head,repo},merge_commit_sha:data.merge});
      if(route==="/pulls/42/reviews")return result(data.reviews);
      if(route==="/git/ref/heads/main")return result({ref:"refs/heads/main",object:{type:"commit",sha:data.merged?data.mergedTip:data.base}});
      if(route==="/git/commits/"+mergedSha)return result({sha:mergedSha,tree:{sha:data.mergedTree},parents:data.mergedParents.map(sha=>({sha}))});
      if(route==="/git/commits/"+head)return result({sha:head,tree:{sha:tree},parents:[{sha:base}]});
      if(route==="/git/commits/"+data.merge)return result({sha:data.merge,tree:{sha:data.mergeTree},parents:data.mergeParents.map(sha=>({sha}))});
      if(route==="/check-runs/1234")return result(created);
      const match=route.match(/^\/commits\/([0-9a-f]{40})\/(check-runs|statuses)$/);
      if(match){
        const revision=match[1];
        if(match[2]==="statuses")return result(data.statuses.get(revision)??[]);
        assert.equal(u.searchParams.get("filter"),"all");assert.equal(u.searchParams.get("per_page"),"100");
        const checks=[...(data.checks.get(revision)??[]),...(revision===head&&created?[created]:[])];
        data.afterInventory?.(revision);
        return result({total_count:checks.length,check_runs:checks});
      }
    }else{
      // Only the separate merger token may invoke the single merge endpoint.
      assert.equal(options.headers.Authorization,"Bearer "+(method==="PUT"?mergeToken:tokens.checksToken));
      const body=JSON.parse(options.body);mutations.push({method,route,body});
      if(method==="PUT"&&route==="/pulls/42/merge"){
        assert.deepEqual(body,{sha:head,merge_method:"squash"});
        const attempt=JSON.parse(readFileSync(join(root,"github-123.head-v2.merge-attempt.json"),"utf8"));
        assert.equal(attempt.head,head);assert.equal(attempt.checkId,1234);
        assert.equal(attempt.requestId,registration.requestId);
        if(data.mergeStatus!==200)return result({message:"merge rejected"},data.mergeStatus);
        data.merged=true;data.afterMerge?.();
        if(data.lostMerge)throw new TypeError("lost response",{cause:{code:"ECONNRESET"}});
        return result({merged:true,sha:mergedSha});
      }
      if(method==="POST"&&route==="/check-runs"){
        assert.equal(body.head_sha,head);assert.equal(body.name,name);assert.equal(body.status,"in_progress");
        if(data.failCreate)return result({},503);
        created={...body,id:1234,app:{id:data.appId},conclusion:null};
        data.afterCreate?.();
        return data.lostCreate?result({},503):result(created,201);
      }
      if(method==="PATCH"&&route==="/check-runs/1234"){
        assert.ok(["success","failure"].includes(body.conclusion));assert.equal(body.status,"completed");
        assert.equal(Object.hasOwn(body,"head_sha"),false);
        if(body.conclusion==="failure"&&data.failRevoke)return result({},503);
        created={...created,...body};
        if(body.conclusion==="success"){data.afterSuccess?.();if(data.lostSuccess)return result({},503);}
        if(body.conclusion==="failure"&&data.lostRevoke)return result({},503);
        return result(created);
      }
    }
    throw new Error("Unexpected endpoint "+method+" "+route);
  });
  const publish=(selected=target,creds=tokens,evidence=signed)=>publishGitHubHeadBoundCheck(root,selected,creds,evidence,async()=>authority);
  const revoke=(selected=target,revision=head)=>revokeGitHubHeadBoundCheck(root,selected,revision,tokens);
  const file=kind=>join(root,"github-123-"+head+".head-v2."+kind+".json");
  const mergeCandidate=(options={})=>mergeGitHubHeadBoundCandidate(root,options.target??target,
    options.mode??"disposable-head-v2",options.tokens??mergeTokens,options.evidence??signed,async()=>authority);
  const attemptFile=join(root,"github-123.head-v2.merge-attempt.json"),mergedFile=join(root,"github-123.head-v2.merged.json");
  return {root,data,keys,expected,registration,signed,policy,publish,revoke,file,mutations,calls,mergeCandidate,attemptFile,mergedFile,
    inspectPublication:()=>inspectGitHubHeadBoundPublication(root,target,tokens,signed,async()=>authority),
    changeAuthority:value=>{authority=value;},getCheck:()=>created,changeCheck:patch=>{created={...created,...patch};},
    revalidate:()=>revalidateHeadBoundAuthorization(root,target,signed,async()=>authority,async()=>({
      protectionDigest:policy.protectionDigest,observation:{target,headRepositoryId:123,state:"open",draft:false,
        mergeable:true,reviewsSatisfied:true,base,currentBase:base,head,headTree:tree,mergeCommit:data.merge,
        mergeTree:tree,mergeParents:[base,head]}}))};
}

test("v2 protection is source pinned, exact and non-bypassing; v1 context cannot satisfy it",()=>{
  const p=protection(),policy=normalizeHeadBoundPolicy(policyFor(p));
  assert.doesNotThrow(()=>assertHeadBoundGitHubProtection(p,policy));
  const changes=[
    x=>x.required_status_checks.strict=false,x=>x.enforce_admins.enabled=false,
    x=>x.allow_force_pushes.enabled=true,x=>x.allow_deletions.enabled=true,x=>x.lock_branch.enabled=true,
    x=>x.block_creations.enabled=false,x=>x.restrictions.users.push({id:2}),
    x=>x.restrictions.teams.push({id:3}),x=>x.restrictions.apps.push({id:4}),
    x=>x.restrictions.apps[0].id=5,x=>x.required_status_checks.checks[1].app_id=-1,
    x=>x.required_status_checks.checks[1].context="mach/trusted-evidence-v1",
    x=>x.required_status_checks.contexts.pop(),x=>x.required_pull_request_reviews.required_approving_review_count=0,
    x=>x.required_pull_request_reviews.dismiss_stale_reviews=false,
    x=>x.required_pull_request_reviews.require_last_push_approval=false,
    x=>x.required_pull_request_reviews.bypass_pull_request_allowances={users:[],teams:[],apps:[{id:9}]},
  ];
  for(const change of changes){const bad=protection();change(bad);assert.throws(()=>assertHeadBoundGitHubProtection(bad,policy));}
});
linuxTest("v2 publishes on exact HEAD, retains historical synthetic SHA and accepts equivalent regeneration between phases",async t=>{
  const f=await fixture(t);
  f.data.afterCreate=()=>{f.data.merge=regenerated;};
  const result=await f.publish();
  assert.deepEqual(result,{version:2,protocol:"head-bound-v2",status:"head-published-at-observation",checkId:1234,
    head,requestId:f.registration.requestId,contextDigest:f.registration.contextDigest});
  assert.deepEqual(f.mutations.map(m=>[m.method,m.body.status,m.body.conclusion]),
    [["POST","in_progress",undefined],["PATCH","completed","success"]]);
  assert.equal(f.getCheck().external_id,"mach:head-v2:"+f.registration.requestId+":"+f.registration.contextDigest);
  for(const kind of ["publication","created","published","seen-"+merge,"seen-"+regenerated]){
    assert.ok(readdirSync(f.root).includes(f.file(kind).split("/").at(-1)));
  }
  await assert.rejects(f.publish(),/EEXIST/);assert.equal(f.mutations.length,2);
  assert.equal((await f.revalidate()).observed.mergeCommit,regenerated);
});
for(const [description,mutate] of [
  ["v1 check",f=>f.data.checks.set(head,[ordinary(),foreign(head,"mach/trusted-evidence-v1")])],
  ["preexisting HEAD check",f=>f.data.checks.set(head,[ordinary(),foreign(head)])],
  ["synthetic check",f=>f.data.checks.set(merge,[foreign(merge)])],
  ["legacy commit status",f=>f.data.statuses.set(head,[{context:name,state:"success"}])],
  ["missing ordinary check",f=>f.data.checks.set(head,[])],
  ["neutral ordinary check",f=>f.data.checks.set(head,[ordinary(head,"neutral")])],
  ["wrong ordinary source",f=>f.data.checks.set(head,[ordinary(head,"success",999)])],
  ["changed protection",f=>{f.data.protection.required_pull_request_reviews.required_approving_review_count=2;}],
  ["inherited ruleset",f=>{f.data.rulesets=[{id:1}];}],
  ["review withdrawn",f=>{f.data.reviews=[];}],
  ["changed base",f=>{f.data.base=regenerated;}],
  ["changed synthetic tree",f=>{f.data.mergeTree=regenerated;}],
  ["changed parents",f=>{f.data.mergeParents=[head,base];}],
]){
  linuxTest("v2 rejects "+description+" before any provider mutation",async t=>{
    const f=await fixture(t);mutate(f);await assert.rejects(f.publish());assert.equal(f.mutations.length,0);
  });
}
linuxTest("v2 rejects duplicate, foreign or stale source on known historical synthetic observation before success",async t=>{
  const f=await fixture(t);
  f.data.afterCreate=()=>{f.data.merge=regenerated;f.data.checks.set(merge,[foreign(merge)]);};
  await assert.rejects(f.publish(),/synthetic history/);
  assert.equal(f.mutations.length,1);assert.equal(f.getCheck().status,"in_progress");
  await assert.rejects(f.publish());assert.equal(f.mutations.length,1);
});
linuxTest("v2 refuses synthetic SHA change inside one inventory window",async t=>{
  const f=await fixture(t);
  f.data.afterInventory=revision=>{if(revision===merge)f.data.merge=regenerated;};
  await assert.rejects(f.publish(),/observation changed/);assert.equal(f.mutations.length,0);
});
linuxTest("v2 wrong check App cannot produce success or revoke unrelated check",async t=>{
  const f=await fixture(t);f.data.appId=999;
  await assert.rejects(f.publish(),/identity/);assert.equal(f.mutations.length,1);
  await assert.rejects(f.revoke(),/identity/);assert.equal(f.mutations.length,1);
});
linuxTest("v2 exact claim revocation works after expiry, is read-only when already reconciled, and invalidates revalidation",async t=>{
  const now=Date.now();t.mock.method(Date,"now",()=>now);
  const f=await fixture(t,1000);await f.publish();
  t.mock.method(Date,"now",()=>now+1001);
  const result=await f.revoke();
  assert.equal(result.status,"head-revoked-at-observation");assert.equal(f.getCheck().conclusion,"failure");
  assert.deepEqual(await f.revoke(),result);assert.equal(f.mutations.length,3);
  assert.ok(readdirSync(f.root).includes(f.file("revoked").split("/").at(-1)));
});
linuxTest("v2 rejects revocation of wrong PR, wrong check identity or altered intent policy before mutation",async t=>{
  const f=await fixture(t);await f.publish();
  await assert.rejects(f.revoke({...target,pullNumber:43}));
  f.changeCheck({external_id:"unrelated"});await assert.rejects(f.revoke(),/identity/);
  f.changeCheck({external_id:f.mutations[0].body.external_id});
  const original=readFileSync(f.file("publication"),"utf8"),intent=JSON.parse(original);
  intent.policy.minimumReviews=2;intent.policy.reviewerIds=[789,790];
  writeFileSync(f.file("publication"),canonicalEvidenceJson(intent)+"\n");
  await assert.rejects(f.revoke(),/registration mismatch/);assert.equal(f.mutations.length,2);
  writeFileSync(f.file("publication"),original);
  await f.revoke();await assert.rejects(f.revalidate(),/revoked/);
});
linuxTest("v2 expiry or authority change after creation prevents success",async t=>{
  const f=await fixture(t);f.data.afterCreate=()=>f.changeAuthority({expected:f.expected,
    publicKey:f.keys.publicKey,policy:{...f.policy,protectionDigest:sha("changed")}});
  await assert.rejects(f.publish(),/policy changed/);assert.equal(f.mutations.length,1);
});
linuxTest("v2 lost creation response is not retried; exact durable intent permits denial",async t=>{
  const f=await fixture(t);f.data.lostCreate=true;
  await assert.rejects(f.publish(),/HTTP 503/);assert.equal(f.mutations.length,1);
  await assert.rejects(f.publish(),/EEXIST/);assert.equal(f.mutations.length,1);
  const revoked=await f.revoke();assert.equal(revoked.status,"head-revoked-at-observation");
  assert.equal(f.mutations.length,2);
});
linuxTest("v2 lost success response leaves no published record, then can revoke",async t=>{
  const f=await fixture(t);f.data.lostSuccess=true;
  await assert.rejects(f.publish(),/HTTP 503/);
  assert.equal(readdirSync(f.root).includes(f.file("published").split("/").at(-1)),false);
  await f.revoke();assert.equal(f.getCheck().conclusion,"failure");
});
linuxTest("v2 uncertain revocation is never blindly repeated; settled failure may be observed without another PATCH",async t=>{
  const f=await fixture(t);await f.publish();f.data.failRevoke=true;
  await assert.rejects(f.revoke(),/HTTP 503/);f.data.failRevoke=false;
  await assert.rejects(f.revoke(),/do not retry/);assert.equal(f.mutations.length,3);
  f.changeCheck({status:"completed",conclusion:"failure"});
  assert.equal((await f.revoke()).status,"head-revoked-at-observation");
  assert.equal(f.mutations.length,3);
});
linuxTest("v2 repository lock spans provider creation and blocks concurrent publication and revocation",async t=>{
  const f=await fixture(t);let entered,release;
  const started=new Promise(resolve=>{entered=resolve;});
  const pause=new Promise(resolve=>{release=resolve;});
  const original=globalThis.fetch;
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    if(options.method==="POST"&&new URL(url).pathname.endsWith("/check-runs")){entered();await pause;}
    return original(url,options);
  });
  const running=f.publish();await started;
  try{await assert.rejects(f.publish(),/EEXIST/);await assert.rejects(f.revoke(),/EEXIST/);}finally{release();}
  assert.equal((await running).status,"head-published-at-observation");
});


const putCount=f=>f.mutations.filter(m=>m.method==="PUT").length;
linuxTest("v2 controller requires exact publication and observes actual squash parent/tree/tip",async t=>{
  const f=await fixture(t);
  await assert.rejects(f.mergeCandidate());assert.equal(putCount(f),0);
  await f.publish();
  f.data.merge=regenerated;
  const result=await f.mergeCandidate();
  assert.deepEqual(result,{version:2,protocol:"head-bound-v2",status:"head-merged-and-observed",target,
    requestId:f.registration.requestId,contextDigest:f.registration.contextDigest,checkId:1234,
    base,head,commit:mergedSha,tree});
  assert.deepEqual(JSON.parse(readFileSync(f.mergedFile,"utf8")),result);
  const attempt=JSON.parse(readFileSync(f.attemptFile,"utf8"));
  assert.equal(attempt.mergeCommit,regenerated);
  assert.equal(attempt.tree,tree);
  assert.equal(putCount(f),1);
  await assert.rejects(f.mergeCandidate(),/attempt spent/);
  assert.equal(putCount(f),1);
});
linuxTest("v2 controller requires explicit disposable mode and three distinct credentials before any provider call",async t=>{
  const f=await fixture(t);
  await assert.rejects(f.mergeCandidate({mode:"production"}),/disposable/);
  await assert.rejects(f.mergeCandidate({tokens:{...tokens,mergeToken:tokens.checksToken}}),/separate/);
  assert.equal(f.calls.length,0);
});
for(const [description,mutate] of [
  ["changed base",f=>{f.data.base=regenerated;}],
  ["changed merge tree",f=>{f.data.mergeTree=regenerated;}],
  ["wrong ordered parents",f=>{f.data.mergeParents=[head,base];}],
  ["withdrawn review",f=>{f.data.reviews=[];}],
  ["unsafe writer restriction",f=>{f.data.protection.restrictions.users.push({id:1});}],
  ["missing ordinary check",f=>{f.data.checks.set(head,[]);}],
  ["neutral ordinary check",f=>{f.data.checks.set(head,[ordinary(head,"neutral")]);}],
  ["wrong App",f=>{f.changeCheck({app:{id:999}});}],
  ["nonpassing trusted check",f=>{f.changeCheck({conclusion:"neutral"});}],
  ["duplicate trusted check",f=>{f.data.checks.set(head,[ordinary(),foreign(head)]);}],
  ["historical synthetic conflict",f=>{f.data.merge=regenerated;f.data.checks.set(merge,[foreign(merge)]);}],
  ["legacy status",f=>{f.data.statuses.set(head,[{context:name,state:"success"}]);}],
  ["changed current authority",f=>{f.changeAuthority({expected:f.expected,publicKey:f.keys.publicKey,
    policy:{...f.policy,mergerAppId:999}});}],
  ["corrupt published record",f=>{writeFileSync(f.file("published"),"{}\n");}],
  ["corrupt created record",f=>{writeFileSync(f.file("created"),"{}\n");}],
  ["corrupt publication intent",f=>{writeFileSync(f.file("publication"),"{}\n");}],
]){
  linuxTest("v2 controller refuses "+description+" without protected mutation",async t=>{
    const f=await fixture(t);await f.publish();mutate(f);
    await assert.rejects(f.mergeCandidate());assert.equal(putCount(f),0);
  });
}
linuxTest("v2 lost publication success response is not merge authority",async t=>{
  const f=await fixture(t);f.data.lostSuccess=true;
  await assert.rejects(f.publish(),/HTTP 503/);
  assert.equal(f.getCheck().conclusion,"success");
  await assert.rejects(f.mergeCandidate());assert.equal(putCount(f),0);
});
linuxTest("v2 expired or revoked claim cannot merge even if provider check still succeeds",async t=>{
  let now=Date.now();t.mock.method(Date,"now",()=>now);
  const f=await fixture(t,1000);await f.publish();now+=1001;
  await assert.rejects(f.mergeCandidate(),/expired/);assert.equal(putCount(f),0);
  await f.revoke();
  f.changeCheck({conclusion:"success"}); // stale provider success is not authority
  await assert.rejects(f.mergeCandidate());assert.equal(putCount(f),0);
});
linuxTest("v2 unexpired but revoked/uncertain claim cannot merge",async t=>{
  const f=await fixture(t);await f.publish();f.data.failRevoke=true;
  await assert.rejects(f.revoke(),/HTTP 503/);
  assert.equal(f.getCheck().conclusion,"success");
  await assert.rejects(f.mergeCandidate(),/revoked/);assert.equal(putCount(f),0);
});
linuxTest("v2 second preflight failure burns attempt even before sending merge PUT",async t=>{
  const f=await fixture(t);await f.publish();
  const fetchBefore=globalThis.fetch;
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    if(readdirSync(f.root).includes("github-123.head-v2.merge-attempt.json"))f.data.reviews=[];
    return fetchBefore(url,options);
  });
  await assert.rejects(f.mergeCandidate());assert.equal(putCount(f),0);
  assert.ok(readdirSync(f.root).includes("github-123.head-v2.merge-attempt.json"));
  await assert.rejects(f.mergeCandidate(),/attempt spent/);
});
linuxTest("v2 provider rejection permanently blocks merge and new registration on that ledger",async t=>{
  const f=await fixture(t);await f.publish();f.data.mergeStatus=405;
  await assert.rejects(f.mergeCandidate(),/HTTP 405/);
  assert.equal(putCount(f),1);assert.equal(f.data.merged,false);
  assert.ok(!readdirSync(f.root).includes("github-123.head-v2.merged.json"));
  const {requestId:unused,...template}=f.expected;
  await assert.rejects(registerHeadBoundRequest(f.root,{...target,pullNumber:43},
    {...template,head:"8".repeat(40)},f.policy,f.keys.publicKey,1000),/attempt spent/);
  await assert.rejects(f.publish(),/attempt spent/);
  f.data.mergeStatus=200;await assert.rejects(f.mergeCandidate(),/attempt spent/);
  assert.equal(putCount(f),1);
  assert.equal((await f.revoke()).status,"head-revoked-at-observation");
});
linuxTest("v2 lost merge response is not retried or recorded as observed merge",async t=>{
  const f=await fixture(t);await f.publish();f.data.lostMerge=true;
  await assert.rejects(f.mergeCandidate(),/ECONNRESET/);
  assert.equal(f.data.merged,true);assert.equal(putCount(f),1);
  assert.ok(!readdirSync(f.root).includes("github-123.head-v2.merged.json"));
  await assert.rejects(f.mergeCandidate(),/attempt spent/);assert.equal(putCount(f),1);
});
for(const [description,mutate] of [
  ["wrong tree",f=>{f.data.mergedTree=regenerated;}],
  ["wrong parent",f=>{f.data.mergedParents=[regenerated];}],
  ["extra parent",f=>{f.data.mergedParents=[base,head];}],
  ["wrong tip",f=>{f.data.mergedTip=regenerated;}],
  ["wrong PR HEAD",f=>{f.data.mergedHead=regenerated;}],
]){
  linuxTest("v2 postcondition "+description+" is an incident not a passing result",async t=>{
    const f=await fixture(t);await f.publish();mutate(f);
    await assert.rejects(f.mergeCandidate());
    assert.equal(putCount(f),1);assert.ok(!readdirSync(f.root).includes("github-123.head-v2.merged.json"));
    await assert.rejects(f.mergeCandidate(),/attempt spent/);
  });
}
linuxTest("v2 lock covers merge PUT and blocks concurrent revocation, publication and merge",async t=>{
  const f=await fixture(t);await f.publish();
  let entered,release;const started=new Promise(resolve=>{entered=resolve;});
  const pause=new Promise(resolve=>{release=resolve;});
  const original=globalThis.fetch;
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    if(options.method==="PUT"){entered();await pause;}
    return original(url,options);
  });
  const running=f.mergeCandidate();await started;
  try{
    await assert.rejects(f.revoke(),/EEXIST/);
    await assert.rejects(f.publish(),/EEXIST/);
    await assert.rejects(f.mergeCandidate(),/EEXIST/);
  }finally{release();}
  assert.equal((await running).status,"head-merged-and-observed");
  assert.equal(putCount(f),1);
});


// P4d2c.4 cross-component controls. These are local/REST fixtures;
// they never contact GitHub or prove provider actor enforcement.
const signedPayload=(f,payload,key=f.keys.privateKey)=>({
  payload,signature:sign(null,Buffer.from(EVIDENCE_DOMAIN+canonicalEvidenceJson(payload)),key).toString("hex"),
});
linuxTest("adversarial: valid signature over incomplete or substituted gates is not publication or merge authority",async t=>{
  const f=await fixture(t);
  const invalid=[
    {...f.signed.payload,gates:[]},
    {...f.signed.payload,gates:[{id:"other",status:"passed",exitCode:0,signal:null}]},
    {...f.signed.payload,gates:[{id:"test",status:"skipped",exitCode:0,signal:null}]},
    {...f.signed.payload,requiredPlanDigest:sha("substituted-plan")},
    {...f.signed.payload,transitionIdentity:sha("unapproved-transition")},
  ];
  for(const payload of invalid)await assert.rejects(f.publish(target,tokens,signedPayload(f,payload)));
  assert.equal(f.mutations.length,0);assert.equal(f.calls.length,0);
  await f.publish();
  for(const payload of invalid)await assert.rejects(f.mergeCandidate({evidence:signedPayload(f,payload)}));
  assert.equal(putCount(f),0);
});
linuxTest("adversarial: post-publication cross-PR/ref and v1 downgrade cannot reuse a v2 success",async t=>{
  const f=await fixture(t);await f.publish();
  for(const selected of [{...target,pullNumber:43},{...target,baseRef:"release"},{...target,repositoryId:124}]){
    await assert.rejects(f.mergeCandidate({target:selected}));assert.equal(putCount(f),0);
  }
  const v1=await import("../../packages/mach-verify/src/wiring.ts");
  await assert.rejects(v1.publishGitHubTrustedCheck(f.root,target,{appId:456,reviewerIds:[789],minimumReviews:1},
    tokens,f.signed,async()=>({expected:f.expected,publicKey:f.keys.publicKey})));
  await assert.rejects(v1.mergeGitHubDisposableCandidate(f.root,target,{appId:456,reviewerIds:[789],minimumReviews:1},
    {version:1,mode:"disposable-one-shot",mergerAppId:567,requiredChecks:[{context:"verify",appId:15368},{context:"mach/trusted-evidence-v1",appId:456}]},
    mergeTokens,f.signed,async()=>({expected:f.expected,publicKey:f.keys.publicKey})));
  assert.equal(f.mutations.length,2);
});
linuxTest("adversarial: current key or complete contract rotation after success cannot authorize merge",async t=>{
  const f=await fixture(t);await f.publish();
  const other=generateKeyPairSync("ed25519");
  const nextPayload=prepareTrustedEvidence(f.expected,sha,sha(other.publicKey.export({type:"spki",format:"der"}))).payload;
  f.changeAuthority({expected:f.expected,publicKey:other.publicKey,policy:f.policy});
  await assert.rejects(f.mergeCandidate({evidence:signedPayload(f,nextPayload,other.privateKey)}));
  const changed=structuredClone(f.expected);
  changed.activeContract.requiredManifest.gates[0].argv=["sh","-c","false"];
  changed.targetContract=structuredClone(changed.activeContract);
  const changedPayload=prepareTrustedEvidence(changed,sha,sha(f.keys.publicKey.export({type:"spki",format:"der"}))).payload;
  f.changeAuthority({expected:changed,publicKey:f.keys.publicKey,policy:f.policy});
  await assert.rejects(f.mergeCandidate({evidence:signedPayload(f,changedPayload)}));
  assert.equal(putCount(f),0);
});
for(const [label,override] of [
  ["pagination",res=>new Response(JSON.stringify(res),{headers:{Link:'<https://api.github.com/next>; rel="next"'}})],
  ["truncated total_count",res=>new Response(JSON.stringify({...res,total_count:res.total_count+1}))],
  ["duplicate provider ID",res=>new Response(JSON.stringify({total_count:2,check_runs:[res.check_runs[0],res.check_runs[0]]}))],
  ["wrong revision",res=>new Response(JSON.stringify({...res,check_runs:res.check_runs.map(c=>({...c,head_sha:regenerated}))}))],
]){
  linuxTest("adversarial: "+label+" in exact HEAD inventory blocks merge",async t=>{
    const f=await fixture(t);await f.publish();
    const original=globalThis.fetch;
    t.mock.method(globalThis,"fetch",async(url,options)=>{
      const response=await original(url,options);
      if(options.method==="GET"&&new URL(url).pathname.endsWith("/commits/"+head+"/check-runs"))
        return override(await response.json());
      return response;
    });
    await assert.rejects(f.mergeCandidate());assert.equal(putCount(f),0);
  });
}
linuxTest("adversarial: missing/unsafe durable records and stale repository lock fail closed",async t=>{
  const f=await fixture(t);await f.publish();
  const path=f.file("created"),original=readFileSync(path,"utf8");
  unlinkSync(path);await assert.rejects(f.mergeCandidate());assert.equal(putCount(f),0);
  const other=join(f.root,"outside-record");writeFileSync(other,original,{mode:0o600});
  symlinkSync(other,path);
  await assert.rejects(f.mergeCandidate());assert.equal(putCount(f),0);
  unlinkSync(path);unlinkSync(other);writeFileSync(path,original,{mode:0o600});
  chmodSync(path,0o644);await assert.rejects(f.mergeCandidate());assert.equal(putCount(f),0);
  chmodSync(path,0o600);
  const lock=join(f.root,"github-123.lock");
  writeFileSync(lock,'{"repositoryId":123,"version":1}\n',{mode:0o600});
  await assert.rejects(f.mergeCandidate(),/EEXIST/);
  await assert.rejects(f.revoke(),/EEXIST/);
  assert.equal(putCount(f),0);
});
linuxTest("adversarial: review withdrawal inside final observation is rejected before protected write",async t=>{
  const f=await fixture(t);await f.publish();
  const original=globalThis.fetch;
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    const response=await original(url,options);
    if(readdirSync(f.root).includes("github-123.head-v2.merge-attempt.json")&&
      options.method==="GET"&&new URL(url).pathname.endsWith("/reviews")&&f.data.reviews.length)
      f.data.reviews=[]; // server returned old approval once, then withdraws it
    return response;
  });
  await assert.rejects(f.mergeCandidate(),/reviews/);
  assert.equal(putCount(f),0);
  assert.ok(readdirSync(f.root).includes("github-123.head-v2.merge-attempt.json"));
});
linuxTest("adversarial: expired after permanent attempt is never sent to merger",async t=>{
  let now=Date.now();t.mock.method(Date,"now",()=>now);
  const f=await fixture(t,1000);await f.publish();
  const original=globalThis.fetch;
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    if(readdirSync(f.root).includes("github-123.head-v2.merge-attempt.json"))now=f.registration.expiresAtMs;
    return original(url,options);
  });
  await assert.rejects(f.mergeCandidate(),/expired/);assert.equal(putCount(f),0);
  await assert.rejects(f.mergeCandidate(),/attempt spent/);
});
linuxTest("adversarial: actual child process killed at mock merge dispatch leaves permanent marker and stale lock",async t=>{
  const f=await fixture(t);await f.publish();
  const url=new URL("../../packages/mach-verify/src/wiring.ts",import.meta.url).href;
  const x={root:f.root,target,tokens:mergeTokens,signed:f.signed,expected:f.expected,policy:f.policy,
    key:f.keys.publicKey.export({type:"spki",format:"pem"}),base,head,tree,merge,repo,review,
    protection:f.data.protection,check:f.getCheck(),ordinary:ordinary(),settings:f.data.settings};
  const childSource='import {readFileSync,existsSync} from "node:fs";import {createPublicKey} from "node:crypto";'+
    'import {mergeGitHubHeadBoundCandidate} from '+JSON.stringify(url)+';'+
    'const x=JSON.parse(readFileSync(0,"utf8"));const res=v=>new Response(JSON.stringify(v));'+
    'globalThis.fetch=async(url,o)=>{const p=new URL(url).pathname;'+
    'if(p==="/graphql")return res(x.settings);'+
    'if(o.method==="PUT"){if(!existsSync(x.root+"/github-123.head-v2.merge-attempt.json")||!existsSync(x.root+"/github-123.lock"))throw Error("missing durable barrier");process.kill(process.pid,"SIGKILL");throw Error("kill failed");}'+
    'if(o.method!=="GET")throw Error("unexpected mutation");'+
    'if(p==="/repos/acme/app")return res(x.repo);if(p.endsWith("/rulesets"))return res([]);if(p.endsWith("/protection"))return res(x.protection);'+
    'if(p.endsWith("/pulls/42"))return res({number:42,state:"open",draft:false,merged:false,mergeable:true,user:{id:999},base:{sha:x.base,ref:"main",repo:x.repo},head:{sha:x.head,repo:x.repo},merge_commit_sha:x.merge});'+
    'if(p.endsWith("/reviews"))return res([x.review]);if(p.endsWith("/git/ref/heads/main"))return res({ref:"refs/heads/main",object:{type:"commit",sha:x.base}});'+
    'if(p.endsWith("/git/commits/"+x.head))return res({sha:x.head,tree:{sha:x.tree},parents:[{sha:x.base}]});'+
    'if(p.endsWith("/git/commits/"+x.merge))return res({sha:x.merge,tree:{sha:x.tree},parents:[{sha:x.base},{sha:x.head}]});'+
    'if(p.endsWith("/statuses"))return res([]);if(p.endsWith("/check-runs/1234"))return res(x.check);'+
    'if(p.endsWith("/commits/"+x.head+"/check-runs"))return res({total_count:2,check_runs:[x.ordinary,x.check]});'+
    'if(p.endsWith("/commits/"+x.merge+"/check-runs"))return res({total_count:0,check_runs:[]});throw Error("unexpected route "+p);};'+
    'await mergeGitHubHeadBoundCandidate(x.root,x.target,"disposable-head-v2",x.tokens,x.signed,async()=>({expected:x.expected,policy:x.policy,publicKey:createPublicKey(x.key)}));';
  const result=await new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,["--input-type=module","-e",childSource],{stdio:["pipe","ignore","pipe"]});
    let stderr="";child.stderr.on("data",b=>{stderr+=b;});
    child.once("error",reject);child.once("close",(code,signal)=>resolve({code,signal,stderr}));
    child.stdin.end(JSON.stringify(x));
  });
  assert.equal(result.signal,"SIGKILL",result.stderr);
  assert.ok(readdirSync(f.root).includes("github-123.lock"));
  assert.ok(readdirSync(f.root).includes("github-123.head-v2.merge-attempt.json"));
  assert.ok(!readdirSync(f.root).includes("github-123.head-v2.merged.json"));
  await assert.rejects(f.mergeCandidate(),/EEXIST/);
  await assert.rejects(f.revoke(),/EEXIST/);
  assert.equal(putCount(f),0); // parent provider never receives a merge
});


linuxTest("published authority inspection makes no provider mutations or merge attempt, and binds exact check and context",async t=>{
  const f=await fixture(t);await f.publish();
  const before=f.mutations.length;
  const seen=await f.inspectPublication();
  assert.deepEqual(seen,{target,requestId:f.registration.requestId,contextDigest:f.registration.contextDigest,
    checkId:1234,base,head,tree});
  assert.equal(f.mutations.length,before);
  assert.ok(!readdirSync(f.root).includes("github-123.head-v2.merge-attempt.json"));
  f.data.merge=regenerated;
  assert.deepEqual(await f.inspectPublication(),seen);
  assert.ok(readdirSync(f.root).includes(f.file("seen-"+regenerated).split("/").at(-1)));
  f.data.reviews=[];
  await assert.rejects(f.inspectPublication());
  assert.equal(f.mutations.length,before);
});
linuxTest("published authority inspection rejects revoked or conflicting success and never sends a merge",async t=>{
  const f=await fixture(t);await f.publish();
  f.changeCheck({conclusion:"neutral"});
  await assert.rejects(f.inspectPublication());
  f.changeCheck({conclusion:"success"});
  await f.revoke();
  await assert.rejects(f.inspectPublication());
  assert.equal(putCount(f),0);
});
