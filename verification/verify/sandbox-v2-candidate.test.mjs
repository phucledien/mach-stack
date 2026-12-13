import assert from "node:assert/strict";
import {test} from "node:test";
import {createHash} from "node:crypto";
import {canonicalEvidenceJson} from "@mach-stack/verify/node";
import {observeV2Authority} from "../../scripts/sandbox-v2-authority.ts";
import {assertCandidateTreeEntries,runV2CandidateStage} from "../../scripts/sandbox-v2-candidate.ts";
import {approvedV2Candidates,v2CandidateStages,selectV2Candidate,seedBlobs,seedReference,observedV2ProtectionDigest,observedPositiveSeed as target} from "../../scripts/sandbox-v2-operator-config.ts";

// Exact operator-reported public protection response; the digest is pinned
// to all fields, including public App metadata. Not a live authority grant.
function snapshot(){
  const url="https://api.github.com/repos/fomodoro/mach-sandbox-v2-positive/branches/main/protection";
  const u="https://api.github.com/users/fomodoro";
  const owner={login:"fomodoro",id:84238467,node_id:"MDEyOk9yZ2FuaXphdGlvbjg0MjM4NDY3",
    avatar_url:"https://avatars.githubusercontent.com/u/84238467?v=4",gravatar_id:"",
    url:u,html_url:"https://github.com/fomodoro",followers_url:u+"/followers",following_url:u+"/following{/other_user}",
    gists_url:u+"/gists{/gist_id}",starred_url:u+"/starred{/owner}{/repo}",subscriptions_url:u+"/subscriptions",
    organizations_url:u+"/orgs",repos_url:u+"/repos",events_url:u+"/events{/privacy}",received_events_url:u+"/received_events",
    type:"Organization",user_view_type:"public",site_admin:false};
  return {url,required_status_checks:{url:url+"/required_status_checks",strict:true,contexts:["verify","mach/trusted-evidence-head-v2"],
    contexts_url:url+"/required_status_checks/contexts",checks:[{context:"verify",app_id:15368},{context:"mach/trusted-evidence-head-v2",app_id:6170607}]},
    restrictions:{url:url+"/restrictions",users_url:url+"/restrictions/users",teams_url:url+"/restrictions/teams",apps_url:url+"/restrictions/apps",
      users:[],teams:[],apps:[{id:6170959,client_id:"Iv23liAMgx7qL8jhI5aa",slug:"mach-merger",node_id:"A_kwHOBQVgg84AXilP",owner,name:"mach-merger",
        description:"",external_url:"https://github.com/phucledien/mach-stack",html_url:"https://github.com/apps/mach-merger",
        created_at:"2026-12-11T17:16:19Z",updated_at:"2026-12-11T17:16:47Z",
        permissions:{contents:"write",metadata:"read",pull_requests:"read"},events:[]}]},
    required_pull_request_reviews:{url:url+"/required_pull_request_reviews",dismiss_stale_reviews:true,require_code_owner_reviews:false,
      require_last_push_approval:true,required_approving_review_count:1},
    required_signatures:{url:url+"/required_signatures",enabled:false},enforce_admins:{url:url+"/enforce_admins",enabled:true},
    required_linear_history:{enabled:false},allow_force_pushes:{enabled:false},allow_deletions:{enabled:false},
    block_creations:{enabled:true},required_conversation_resolution:{enabled:false},lock_branch:{enabled:false},allow_fork_syncing:{enabled:false}};
}
test("full observed canonical protection snapshot matches owner digest",()=>{
  assert.equal(createHash("sha256").update(canonicalEvidenceJson(snapshot())).digest("hex"),observedV2ProtectionDigest);
});
test("exact immutable control and separately gated positive capability pins",()=>{
  const expected=[
  {
    "caseId": "positive-control",
    "pullNumber": 1,
    "authorId": 14150687,
    "reviewerId": 46081290,
    "head": "716e9a10abcabeed7a03c3441fd9bbdd18922916",
    "tree": "dd5bf08867f65b366f9457bfcf329aa113ff74fd",
    "image": "sha256:686e765c6ec1020f946ba08ab7892890b832ba7109c6f957d461266976d62128",
    "keyId": "2af5b6bc49fc0cab00bdec6d86efb17ee6aa64cad84236e558cd27c482c3952c",
    "ttlMs": 1800000,
    "stages": [
      "preflight",
      "verify"
    ]
  },
  {
    "caseId": "negative-control",
    "pullNumber": 2,
    "authorId": 14150687,
    "reviewerId": 46081290,
    "head": "58b2a275733f14e7c5d0d5f642ceba5f34249ff7",
    "tree": "a65d84a455f2c91dd53529ebc8d94efc1195085d",
    "image": "sha256:686e765c6ec1020f946ba08ab7892890b832ba7109c6f957d461266976d62128",
    "keyId": "2af5b6bc49fc0cab00bdec6d86efb17ee6aa64cad84236e558cd27c482c3952c",
    "ttlMs": 1800000,
    "stages": [
      "preflight",
      "verify"
    ]
  },
  {
    "caseId": "positive",
    "pullNumber": 3,
    "authorId": 14150687,
    "reviewerId": 46081290,
    "head": "991b3e4775b9c8bb3398f1738316404b1da118e5",
    "tree": "dd5bf08867f65b366f9457bfcf329aa113ff74fd",
    "image": "sha256:686e765c6ec1020f946ba08ab7892890b832ba7109c6f957d461266976d62128",
    "keyId": "2af5b6bc49fc0cab00bdec6d86efb17ee6aa64cad84236e558cd27c482c3952c",
    "ttlMs": 3600000,
    "stages": [
      "preflight",
      "verify",
      "publish",
      "worker-probe",
      "merge",
      "revoke"
    ]
  }
];
  assert.deepEqual(approvedV2Candidates,expected);
  assert.ok(Object.isFrozen(approvedV2Candidates));
  for(const pin of approvedV2Candidates){
    assert.ok(Object.isFrozen(pin));assert.ok(Object.isFrozen(pin.stages));
    for(const stage of pin.stages){
      const selected=selectV2Candidate([stage,pin.caseId,"/does-not-exist"]);
      assert.equal(selected.pin,pin);assert.equal(selected.stage,stage);
      assert.equal(selected.directory,"/does-not-exist");
    }
    assert.throws(()=>{pin.head="0".repeat(40);},TypeError);
    assert.throws(()=>pin.stages.push("merge"),TypeError);
  }
});
test("unapproved cases and control nonverification stages refuse before IO",async t=>{
  const fetch=t.mock.method(globalThis,"fetch",()=>{throw Error("No provider access allowed");});
  for(const id of ["missing-check","source-spoof","unknown"]){
    for(const stage of v2CandidateStages){
      const args=[stage,id,"/does-not-exist"];
      assert.throws(()=>selectV2Candidate(args),/disabled/);
      await assert.rejects(runV2CandidateStage(args,"a".repeat(40),"b".repeat(40)),/disabled/);
    }
  }
  for(const pin of approvedV2Candidates){
    for(const stage of v2CandidateStages.filter(stage=>!pin.stages.includes(stage))){
      const args=[stage,pin.caseId,"/does-not-exist"];
      assert.throws(()=>selectV2Candidate(args),/disabled/);
      await assert.rejects(runV2CandidateStage(args,"a".repeat(40),"b".repeat(40)),/disabled/);
    }
    for(const args of [["verify",pin.caseId,"/tmp","--enable"],["verify",pin.caseId,"relative"],["verify",pin.caseId,"/tmp","--head"],["verify",pin.caseId,"/tmp\0x"]]){
      assert.throws(()=>selectV2Candidate(args));
      await assert.rejects(runV2CandidateStage(args,"a".repeat(40),"b".repeat(40)));
    }
  }
  assert.equal(fetch.mock.callCount(),0);
});
test("candidate tree inventory exact quote-only change; no arbitrary files or modes",()=>{
  const entries=negative=>Object.entries({...seedBlobs,[seedReference.candidateFile]:negative?seedReference.negativeQuoteBlob:seedReference.positiveQuoteBlob})
    .map(([path,sha])=>({path,sha,mode:"100644"}));
  assert.doesNotThrow(()=>assertCandidateTreeEntries(entries(false),false));
  assert.doesNotThrow(()=>assertCandidateTreeEntries(entries(true),true));
  assert.throws(()=>assertCandidateTreeEntries(entries(true),false));
  for(const mutate of [
    x=>x.pop(),x=>x.push({...x[0]}),x=>{x[0].sha="0".repeat(40)},x=>{x[0].mode="120000"},x=>{x[0].path="extra"},x=>{x[0].extra=true},
  ]){
    const e=entries(false);mutate(e);assert.throws(()=>assertCandidateTreeEntries(e,false));
  }
});
function provider(t,change={}){
  const root="/repos/"+target.repository;
  let protectionReads=0;
  const reads=[];
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    const u=new URL(url);assert.equal(u.origin,"https://api.github.com");assert.equal(opts.redirect,"error");
    reads.push([opts.method,u.pathname]);let body;
    if(u.pathname==="/graphql"){
      assert.equal(opts.method,"POST");
      const query=JSON.parse(opts.body);assert.match(query.query,/^query MachV2Settings/);assert.equal(query.variables.owner,"fomodoro");
      body={data:{repository:{databaseId:target.repositoryId,nameWithOwner:target.repository,autoMergeAllowed:!!change.autoMerge,squashMergeAllowed:true}}};
    }else{
      assert.equal(opts.method,"GET");
      assert.ok(u.pathname.startsWith(root));
      const route=u.pathname.slice(root.length);
      if(route==="")body={id:target.repositoryId,full_name:target.repository,owner:{type:"Organization"},private:false,archived:false,default_branch:"main"};
      else if(route==="/rulesets")body=change.ruleset?[{id:1}]:[];
      else if(route==="/collaborators/hnat1504/permission")body={permission:change.reviewerRole??"write",role_name:change.reviewerRole??"write",
        user:{login:"hnat1504",type:"User",id:46081290}};
      else if(route==="/branches/main/protection"){
        body=snapshot();protectionReads++;
        if(change.digest||(change.drift&&protectionReads===2))body.restrictions.apps[0].description="changed";
        if(change.extraWriter)body.restrictions.users.push({id:99});
      }
      else if(route==="/branches/main")body={protected:true,commit:{sha:change.base?"0".repeat(40):target.baseCommit}};
      else if(route==="/git/commits/"+target.baseCommit)body={sha:target.baseCommit,tree:{sha:target.baseTree}};
      else if(route==="/collaborators")body=[{login:"phucledien",id:14150687,role_name:"admin",permissions:{pull:true,triage:true,push:true,maintain:true,admin:true}},
        {login:"hnat1504",id:46081290,role_name:"write",permissions:{pull:true,triage:true,push:true,maintain:false,admin:!!change.privilegedReviewer}}];
      else throw Error("Unexpected endpoint "+route);
    }
    return new Response(JSON.stringify(body),{status:200,headers:change.pagination&&u.pathname.endsWith("/collaborators")?{link:'<https://api.github.com/next>; rel="next"'}:{}});
  });
  return reads;
}
test("fixed authority read uses actual canonical protection and independent reviewer/actor inventory",async t=>{
  const reads=provider(t);
  const result=await observeV2Authority("reader_fixture_credential",46081290);
  assert.equal(result.reviewer.id,46081290);assert.equal(result.providerWrites,false);
  assert.equal(result.liveStagesEnabled,false);assert.equal(result.actors[0].admin,true);
  assert.equal(reads.filter(([method])=>method==="POST").length,1);
  assert.equal(reads.filter(([,p])=>p.endsWith("/protection")).length,2);
});
for(const [name,change] of [
  ["auto merge",{autoMerge:true}],["ruleset",{ruleset:true}],["reviewer role",{reviewerRole:"admin"}],
  ["extra writer",{extraWriter:true}],["metadata digest drift",{digest:true}],["mid-read protection change",{drift:true}],
  ["base movement",{base:true}],["privileged reviewer",{privilegedReviewer:true}],["paginated actors",{pagination:true}],
]){
  test("authority rejects "+name,async t=>{provider(t,change);await assert.rejects(observeV2Authority("reader_fixture_credential",46081290));});
}
test("authority refuses a changed immutable reviewer pin",async t=>{
  provider(t);await assert.rejects(observeV2Authority("reader_fixture_credential",1234),/identity or role/);
});
