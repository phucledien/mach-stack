// Setup-only native shell. No generic target, candidate authorization,
// success check, branch protection mutation or merge endpoint.
import {createPrivateKey,sign} from "node:crypto";
import {closeSync,constants,fstatSync,fsyncSync,lstatSync,openSync,readFileSync,readdirSync,realpathSync,writeFileSync} from "node:fs";
import path from "node:path";
import {observedPositiveSeed as target,bootstrapFixture as fixture,setupApps,approvedV2NegativeProbes} from "./sandbox-v2-operator-config.ts";
import type {SetupRole} from "./sandbox-v2-operator-config.ts";
import {exactPermissions,isGitHubBearer} from "./sandbox-operator-config.ts";

const root="/repos/"+target.repository;
const roles=["verifier","merger","worker"] as const;
function requireThat(ok:unknown,message:string):asserts ok{if(!ok)throw new Error(message);}
function obj(value:unknown):Record<string,unknown>{
  requireThat(value!==null&&typeof value==="object"&&!Array.isArray(value),"Invalid provider object");
  return value as Record<string,unknown>;
}
function arr(value:unknown):unknown[]{
  requireThat(Array.isArray(value)&&value.length<100,"Incomplete provider inventory");
  return value;
}
function privateDir(directory:string):string{
  const s=lstatSync(directory);
  requireThat(path.isAbsolute(directory)&&realpathSync(directory)===path.resolve(directory)&&
    s.isDirectory()&&!s.isSymbolicLink()&&s.uid===process.getuid?.()&&(s.mode&0o777)===0o700,
    "Expected private canonical authority directory");
  return directory;
}
function privateFile(directory:string,name:string):Buffer{
  const fd=openSync(path.join(directory,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const s=fstatSync(fd);
    requireThat(s.isFile()&&s.uid===process.getuid?.()&&s.nlink===1&&(s.mode&0o777)===0o600&&
      s.size>0&&s.size<=32768,"Invalid private authority file");
    return readFileSync(fd);
  }finally{closeSync(fd);}
}
function durable(directory:string,name:string,value:unknown):void{
  const fd=openSync(path.join(directory,name),constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  try{writeFileSync(fd,JSON.stringify(value)+"\n");fsyncSync(fd);}finally{closeSync(fd);}
  const dir=openSync(directory,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
  try{fsyncSync(dir);}finally{closeSync(dir);}
}
type Method="GET"|"POST"|"DELETE";
async function api(credential:string,endpoint:string,method:Method="GET",body?:unknown):Promise<unknown>{
  const response=await fetch("https://api.github.com"+endpoint,{
    method,redirect:"error",signal:AbortSignal.timeout(15000),
    headers:{Authorization:"Bearer "+credential,Accept:"application/vnd.github+json",
      "X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json",
      "Cache-Control":"no-cache, no-store",Connection:"close"},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  }).catch(()=>{throw new Error("GitHub setup transport failed; outcome unconfirmed");});
  const expected=method==="POST"&&endpoint!=="/graphql"?201:method==="DELETE"?204:200;
  if(response.status!==expected||response.headers.get("link")?.includes('rel="next"')){
    await response.body?.cancel();
    throw new Error("GitHub setup response rejected: HTTP "+response.status);
  }
  if(expected===204){await response.body?.cancel();return null;}
  const stream=response.body?.getReader();requireThat(stream,"Missing provider response");
  const chunks:Uint8Array[]=[];let size=0;
  try{
    for(;;){const next=await stream.read();if(next.done)break;size+=next.value.byteLength;
      requireThat(size<=2*1024*1024,"Provider response exceeds bound");chunks.push(next.value);}
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks))) as unknown;
  }finally{await stream.cancel();stream.releaseLock();}
}
function repoIdentity(value:unknown):void{
  const r=obj(value);
  requireThat(r.id===target.repositoryId&&r.full_name===target.repository&&
    obj(r.owner).type==="Organization"&&r.private===false&&r.archived===false&&r.default_branch==="main",
    "Unexpected setup repository identity");
}
function jwtFor(role:SetupRole,pem:Buffer):string{
  const key=createPrivateKey(pem);
  requireThat(key.asymmetricKeyType==="rsa","Expected RSA App key");
  const b64=(value:unknown)=>Buffer.from(JSON.stringify(value)).toString("base64url");
  const now=Math.floor(Date.now()/1000);
  const input=b64({alg:"RS256",typ:"JWT"})+"."+b64({iss:String(setupApps[role].appId),iat:now-60,exp:now+540});
  return input+"."+sign("RSA-SHA256",Buffer.from(input),key).toString("base64url");
}
// Tokens exist only inside the callback. Verify exact installation identity,
// exact permissions and single-target minted scope, even for reused Apps.
async function withApp<T>(directory:string,role:SetupRole,action:(token:string)=>Promise<T>,scope:{repository:string;repositoryId:number}=target):Promise<T>{
  requireThat(scope===target||approvedV2NegativeProbes.some(p=>p===scope),"Unreviewed App token scope");
  const scopedRoot="/repos/"+scope.repository;
  const app=setupApps[role];
  const jwt=jwtFor(role,privateFile(directory,role+".pem"));
  const installation=obj(await api(jwt,scopedRoot+"/installation"));
  requireThat(installation.id===app.installationId&&installation.app_id===app.appId&&
    installation.repository_selection==="selected"&&installation.suspended_at===null&&
    exactPermissions(installation.permissions,app.permissions),"App installation identity or permission mismatch");
  const minted=obj(await api(jwt,"/app/installations/"+app.installationId+"/access_tokens","POST",{
    repository_ids:[scope.repositoryId],
    permissions:Object.fromEntries(Object.entries(app.permissions).filter(([name])=>name!=="metadata")),
  }));
  requireThat(isGitHubBearer(minted.token),"Invalid minted credential; stop and reconcile");
  const token=minted.token;
  try{
    requireThat(exactPermissions(minted.permissions,app.permissions),"Minted permission mismatch");
    const repositories=obj(await api(token,"/installation/repositories?per_page=100"));
    const list=arr(repositories.repositories);
    requireThat(repositories.total_count===1&&list.length===1&&obj(list[0]).id===scope.repositoryId&&
      obj(list[0]).full_name===scope.repository,"Minted token repository scope mismatch");
    return await action(token);
  }finally{
    await api(token,"/installation/token","DELETE");
  }
}
function preflightRecord(revision:string,tree:string){
  return {version:2,case:"credential-preflight",repository:target.repository,repositoryId:target.repositoryId,
    verifierRevision:revision,verifierTree:tree,apps:roles.map(role=>({role,...setupApps[role],tokenScope:[target.repositoryId],revoked:true})),
    candidateWrites:false,protectionWrites:false,mergeAttempted:false};
}
function sameRecord(actual:unknown,expected:unknown):boolean{
  // Audit is produced by this fixed runner and checked byte-for-byte after
  // parsing. It is an operator record, not signed candidate evidence.
  return JSON.stringify(actual)===JSON.stringify(expected);
}
async function assertBootstrapTarget(reader:string):Promise<void>{
  repoIdentity(await api(reader,root));
  const main=obj(await api(reader,root+"/branches/main"));
  requireThat(main.name==="main"&&obj(main.commit).sha===target.baseCommit&&main.protected===false,
    "Unexpected baseline or protection; stop bootstrap");
  const branches=arr(await api(reader,root+"/branches?per_page=100")).map(obj);
  requireThat(branches.length===2&&branches.some(b=>b.name==="main"&&obj(b.commit).sha===target.baseCommit)&&
    branches.some(b=>b.name===fixture.branch&&obj(b.commit).sha===fixture.head),"Unexpected bootstrap branch inventory");
  requireThat(arr(await api(reader,root+"/pulls?state=all&per_page=100")).length===0,"Candidate PR exists; stop bootstrap");
  const c=obj(await api(reader,root+"/git/commits/"+fixture.head));
  const parents=arr(c.parents);
  requireThat(c.sha===fixture.head&&obj(c.tree).sha===fixture.tree&&parents.length===1&&obj(parents[0]).sha===fixture.parent,
    "Unexpected throwaway commit");
  requireThat(arr(await api(reader,root+"/rulesets?includes_parents=true&per_page=100")).length===0,"Unexpected rulesets");
}
async function checks(token:string):Promise<Record<string,unknown>[]>{
  const v=obj(await api(token,root+"/commits/"+fixture.head+"/check-runs?filter=all&per_page=100"));
  const list=arr(v.check_runs).map(obj);
  requireThat(v.total_count===list.length&&list.every(c=>c.head_sha===fixture.head)&&
    new Set(list.map(c=>c.id)).size===list.length,"Incomplete bootstrap check inventory");
  return list.filter(c=>c.name===fixture.name);
}
function checkIdentity(value:unknown,id?:number):number{
  const c=obj(value);
  requireThat(typeof c.id==="number"&&Number.isSafeInteger(c.id)&&c.id>0&&(id===undefined||c.id===id)&&
    c.name===fixture.name&&c.head_sha===fixture.head&&c.external_id===fixture.externalId&&
    obj(c.app).id===setupApps.verifier.appId&&c.status==="completed"&&c.conclusion==="failure",
    "Bootstrap check identity/state mismatch");
  return c.id;
}
// Called by the trusted CLI after clean revision/tree pin validation.
// Exported for local transport fixtures, not a worker endpoint.
export async function runV2SetupStage(mode:"credential-preflight"|"bootstrap-check",directory:string,revision:string,tree:string):Promise<unknown>{
  requireThat(process.platform==="linux"&&/^[0-9a-f]{40}$/.test(revision)&&/^[0-9a-f]{40}$/.test(tree),"Expected Linux and reviewed runner pins");
  requireThat(path.basename(directory)==="mach-sandbox-v2-authority","Use distinct v2 authority directory");
  privateDir(directory);
  const audit=privateDir(path.join(directory,"audit"));
  const ledger=privateDir(path.join(directory,"ledger"));
  requireThat(readdirSync(ledger).length===0,"Expected unused v2 authorization ledger");
  const record=preflightRecord(revision,tree);
  if(mode==="credential-preflight"){
    requireThat(!readdirSync(audit).includes("credential-preflight-attempt.json")&&!readdirSync(audit).includes("credential-preflight.json")&&!readdirSync(audit).includes("bootstrap-attempt.json"),
      "Setup already recorded; preserve audit and review");
    durable(audit,"credential-preflight-attempt.json",{version:2,repositoryId:target.repositoryId,verifierRevision:revision,verifierTree:tree});
    for(const role of roles)await withApp(directory,role,async()=>{});
    durable(audit,"credential-preflight.json",record);
    return record;
  }
  requireThat(mode==="bootstrap-check","Unsupported setup stage");
  const prior:unknown=JSON.parse(privateFile(audit,"credential-preflight.json").toString("utf8"));
  requireThat(sameRecord(prior,record),"Missing exact preflight proof for this runner revision");
  requireThat(!readdirSync(audit).includes("bootstrap-attempt.json"),"Bootstrap already attempted; do not retry");
  const reader=privateFile(directory,"reader.token").toString("utf8").trim();
  requireThat(isGitHubBearer(reader),"Invalid reader credential");
  await assertBootstrapTarget(reader);
  const result=await withApp(directory,"verifier",async token=>{
    requireThat(token!==reader,"Separate reader and verifier credentials required");
    requireThat((await checks(token)).length===0,"Existing bootstrap check; stop and reconcile");
    await assertBootstrapTarget(reader);
    durable(audit,"bootstrap-attempt.json",{version:2,case:"bootstrap-attempt",repositoryId:target.repositoryId,
      verifierRevision:revision,verifierTree:tree,...fixture,appId:setupApps.verifier.appId});
    const id=checkIdentity(await api(token,root+"/check-runs","POST",{
      name:fixture.name,head_sha:fixture.head,external_id:fixture.externalId,status:"completed",conclusion:"failure",
      output:{title:"Mach v2 source bootstrap — nonpassing",summary:"Throwaway source identity probe only. No evidence or merge authorization."},
    }));
    checkIdentity(await api(token,root+"/check-runs/"+id),id);
    const list=await checks(token);
    requireThat(list.length===1,"Ambiguous bootstrap check");
    checkIdentity(list[0],id);
    await assertBootstrapTarget(reader);
    return {version:2,case:"nonpassing-bootstrap-observed",repositoryId:target.repositoryId,head:fixture.head,
      checkId:id,appId:setupApps.verifier.appId,name:fixture.name,externalId:fixture.externalId,
      status:"completed",conclusion:"failure",evidenceIssued:false,baseUnchanged:true,mergeAttempted:false};
  });
  const proof={...result,verifierTokenRevoked:true};
  durable(audit,"bootstrap-proof.json",proof);
  return proof;
}

// Internal operator composition helpers, still fixed-origin and fixed sandbox App scope.
export {requireThat,obj,arr,privateDir,privateFile,durable,api,withApp,repoIdentity};
