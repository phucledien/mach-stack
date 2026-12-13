import assert from "node:assert/strict";
import {test} from "node:test";
import {generateKeyPairSync} from "node:crypto";
import {mkdirSync,mkdtempSync,writeFileSync,readdirSync,rmSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {runV2SetupStage} from "../../scripts/sandbox-v2-setup.ts";
import {setupApps,bootstrapFixture as boot,observedPositiveSeed as target,parseV2SetupArgs} from "../../scripts/sandbox-v2-operator-config.ts";

const revision="a".repeat(40),tree="b".repeat(40);
const linuxTest=(name,fn)=>test(name,{skip:process.platform!=="linux"?"Linux authority boundary":false},fn);
const pem=generateKeyPairSync("rsa",{modulusLength:2048}).privateKey.export({type:"pkcs8",format:"pem"});
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),"mach-v2-setup-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const dir=join(root,"mach-sandbox-v2-authority");
  mkdirSync(dir,{mode:0o700});
  for(const d of ["audit","ledger"])mkdirSync(join(dir,d),{mode:0o700});
  for(const role of Object.keys(setupApps))writeFileSync(join(dir,role+".pem"),pem,{mode:0o600});
  const reader="reader_fixture_credential";
  writeFileSync(join(dir,"reader.token"),reader,{mode:0o600});
  const calls=[],writes=[],revoked=[];
  const data={wrongInstall:false,extraPermission:false,wrongScope:false,failedRevoke:false,lostCreate:false,wrongCheck:false,changedBase:false};
  let created;
  const roleFor=token=>Object.keys(setupApps).find(role=>token==="token_fixture_"+role+"_credential");
  const json=(v,status=200)=>new Response(JSON.stringify(v),{status});
  t.mock.method(globalThis,"fetch",async(url,o)=>{
    const u=new URL(url),p=u.pathname,method=o.method;
    assert.equal(u.origin,"https://api.github.com");assert.equal(o.redirect,"error");
    assert.equal(o.headers.Connection,"close");assert.ok(o.signal);
    const token=o.headers.Authorization.slice(7),role=roleFor(token);
    calls.push({p,method,role});
    if(p.endsWith("/installation")&&method==="GET"){
      const payload=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"));
      const app=Object.values(setupApps).find(a=>String(a.appId)===payload.iss);
      assert.ok(app);
      return json({id:data.wrongInstall?999:app.installationId,app_id:app.appId,repository_selection:"selected",
        suspended_at:null,permissions:data.extraPermission?{...app.permissions,administration:"write"}:app.permissions});
    }
    if(p.startsWith("/app/installations/")&&method==="POST"){
      const selected=Object.keys(setupApps).find(k=>p==="/app/installations/"+setupApps[k].installationId+"/access_tokens");
      assert.ok(selected);
      const app=setupApps[selected];
      const body=JSON.parse(o.body);
      assert.deepEqual(body.repository_ids,[target.repositoryId]);
      assert.deepEqual(body.permissions,Object.fromEntries(Object.entries(app.permissions).filter(([k])=>k!=="metadata")));
      return json({token:"token_fixture_"+selected+"_credential",permissions:app.permissions},201);
    }
    if(p==="/installation/repositories"){
      assert.ok(role);
      return json({total_count:data.wrongScope?2:1,repositories:data.wrongScope?
        [{id:target.repositoryId,full_name:target.repository},{id:1492922059,full_name:"fomodoro/mach-sandbox"}]:
        [{id:target.repositoryId,full_name:target.repository}]});
    }
    if(p==="/installation/token"&&method==="DELETE"){
      assert.ok(role);revoked.push(role);
      return new Response(null,{status:data.failedRevoke?403:204});
    }
    const prefix="/repos/"+target.repository;
    assert.ok(p.startsWith(prefix));
    const route=p.slice(prefix.length);
    if(method==="GET"&&!route.includes("/check-runs")){
      assert.equal(token,reader);
      if(route==="")return json({id:target.repositoryId,full_name:target.repository,owner:{type:"Organization"},private:false,archived:false,default_branch:"main"});
      if(route==="/branches/main")return json({name:"main",commit:{sha:data.changedBase?"9".repeat(40):target.baseCommit},protected:false});
      if(route==="/branches")return json([{name:"main",commit:{sha:target.baseCommit}},{name:boot.branch,commit:{sha:boot.head}}]);
      if(route==="/pulls"||route==="/rulesets")return json([]);
      if(route==="/git/commits/"+boot.head)return json({sha:boot.head,tree:{sha:boot.tree},parents:[{sha:boot.parent}]});
    }
    if(route.includes("/check-runs")){
      assert.equal(role,"verifier");
      if(method==="GET"&&route.endsWith("/check-runs"))return json({total_count:created?1:0,check_runs:created?[created]:[]});
      if(method==="GET"&&route==="/check-runs/1234")return json(created);
      if(method==="POST"&&route==="/check-runs"){
        assert.ok(readdirSync(join(dir,"audit")).includes("bootstrap-attempt.json"));
        const body=JSON.parse(o.body);
        assert.equal(body.name,boot.name);assert.equal(body.head_sha,boot.head);assert.equal(body.external_id,boot.externalId);
        assert.equal(body.status,"completed");assert.equal(body.conclusion,"failure");writes.push(body);
        created={...body,id:1234,app:{id:data.wrongCheck?999:setupApps.verifier.appId}};
        if(data.lostCreate)throw new Error("fixture network failure");
        return json(created,201);
      }
    }
    throw new Error("Unexpected setup endpoint "+method+" "+p);
  });
  const run=mode=>runV2SetupStage(mode,dir,revision,tree);
  return {dir,data,calls,writes,revoked,run,audit:()=>readdirSync(join(dir,"audit"))};
}

test("only fixed setup stages accepted; no arbitrary repository or revision",()=>{
  for(const args of [["merge","/tmp"],["bootstrap-check","/tmp","extra"],["credential-preflight","relative"],["activate","/tmp"]])
    assert.throws(()=>parseV2SetupArgs(args));
});
linuxTest("three App preflights mint exact repo-scoped tokens and revoke; bootstrap is separate failure only",async t=>{
  const f=fixture(t);
  const p=await f.run("credential-preflight");
  assert.equal(p.apps.length,3);
  assert.deepEqual(f.revoked,["verifier","merger","worker"]);assert.equal(f.writes.length,0);
  assert.ok(f.audit().includes("credential-preflight.json"));
  const result=await f.run("bootstrap-check");
  assert.equal(result.checkId,1234);assert.equal(result.conclusion,"failure");
  assert.equal(result.evidenceIssued,false);assert.equal(result.mergeAttempted,false);
  assert.deepEqual(f.revoked,["verifier","merger","worker","verifier"]);
  assert.equal(f.writes.length,1);assert.ok(f.audit().includes("bootstrap-proof.json"));
  assert.equal(readFileSync(join(f.dir,"audit","bootstrap-proof.json"),"utf8").includes("token_fixture"),false);
  await assert.rejects(f.run("bootstrap-check"),/already attempted/);
  assert.equal(f.writes.length,1);
  assert.deepEqual(readdirSync(join(f.dir,"ledger")),[]);
});
for(const [name,patch,revocations] of [
  ["wrong installation",{wrongInstall:true},0],
  ["extra permission",{extraPermission:true},0],
  ["wrong scope",{wrongScope:true},1],
  ["failed token cleanup",{failedRevoke:true},1],
]){
  linuxTest("setup refuses "+name+" without successful proof or writes",async t=>{
    const f=fixture(t);Object.assign(f.data,patch);
    await assert.rejects(f.run("credential-preflight"));
    assert.equal(f.revoked.length,revocations);assert.equal(f.writes.length,0);
    assert.ok(!f.audit().includes("credential-preflight.json"));
    await assert.rejects(f.run("credential-preflight"),/already recorded/);
  });
}
linuxTest("bootstrap refuses missing preflight, wrong baseline and stale runner pins",async t=>{
  const f=fixture(t);
  await assert.rejects(f.run("bootstrap-check"));assert.equal(f.calls.length,0);
  await f.run("credential-preflight");
  await assert.rejects(runV2SetupStage("bootstrap-check",f.dir,"c".repeat(40),tree),/exact preflight/);
  f.data.changedBase=true;await assert.rejects(f.run("bootstrap-check"),/baseline/);
  assert.equal(f.writes.length,0);
});
for(const patch of [{lostCreate:true},{wrongCheck:true}]){
  linuxTest("bootstrap uncertainty burns the attempt and still revokes token "+JSON.stringify(patch),async t=>{
    const f=fixture(t);await f.run("credential-preflight");Object.assign(f.data,patch);
    await assert.rejects(f.run("bootstrap-check"));
    assert.equal(f.writes.length,1);assert.equal(f.revoked.at(-1),"verifier");
    assert.ok(f.audit().includes("bootstrap-attempt.json"));assert.ok(!f.audit().includes("bootstrap-proof.json"));
    await assert.rejects(f.run("bootstrap-check"),/already attempted/);
    assert.equal(f.writes.length,1);
  });
}
