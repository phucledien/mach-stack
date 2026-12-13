// Explicit provider denial operations only. No authorized-merge fallback.
// Callers must select a compiled reviewed case and independently refresh
// exact authority before and after each mutation. A denial is an observation,
// not a claim that the provider rejected for one particular reason.
import {createHash} from "node:crypto";
import {canonicalEvidenceJson} from "@mach-stack/verify/node";
import type {HeadBoundPublishedObservation} from "@mach-stack/verify/node";
import {requireThat,obj} from "./sandbox-v2-setup.ts";
import {observedPositiveSeed,setupApps} from "./sandbox-v2-operator-config.ts";
import {isGitHubBearer} from "./sandbox-operator-config.ts";

const deniedStatuses=[403,405,409,422] as const;
type ProbeOperation="protected-push"|"worker-merge"|"negative-merge";
type ProbeBinding=Readonly<{repository:string;repositoryId:number;pullNumber:number;base:string;head:string;tree:string}>;
export type WorkerDenialProof=Readonly<{
  version:2;case:"worker-denials-observed";workerAppId:number;workerInstallationId:number;
  binding:HeadBoundPublishedObservation;pushStatus:number;mergeStatus:number;
  workerTokenRevoked:true;verifierTokenRevoked:true;
}>;
const equal=(a:unknown,b:unknown)=>canonicalEvidenceJson(a)===canonicalEvidenceJson(b);
function validStatus(s:unknown):s is number{return typeof s==="number"&&deniedStatuses.some(x=>x===s);}
function validOid(s:unknown):s is string{return typeof s==="string"&&/^[0-9a-f]{40}$/.test(s)&&/[1-9a-f]/.test(s);}
function validateBinding(b:ProbeBinding){
  requireThat(/^fomodoro\/mach-sandbox-v2-[a-z0-9-]+$/.test(b.repository)&&
    Number.isSafeInteger(b.repositoryId)&&b.repositoryId>0&&b.repositoryId!==1492922059&&
    Number.isSafeInteger(b.pullNumber)&&b.pullNumber>0&&validOid(b.base)&&validOid(b.head)&&validOid(b.tree)&&b.base!==b.head,
    "Invalid independently pinned probe binding");
}
export async function dispatchDenialProbe(token:string,binding:ProbeBinding,operation:ProbeOperation):Promise<number>{
  validateBinding(binding);
  requireThat(isGitHubBearer(token),"Expected scoped actor token");
  requireThat(operation==="protected-push"||operation==="worker-merge"||operation==="negative-merge","Unsupported probe operation");
  const positive=binding.repository===observedPositiveSeed.repository&&binding.repositoryId===observedPositiveSeed.repositoryId;
  requireThat(operation==="negative-merge"?!positive&&binding.repository!==observedPositiveSeed.repository&&
    binding.repositoryId!==observedPositiveSeed.repositoryId:positive,"Wrong repository class for probe");
  const root="/repos/"+binding.repository;
  const push=operation==="protected-push";
  const endpoint=push?root+"/git/refs/heads/main":root+"/pulls/"+binding.pullNumber+"/merge";
  const response=await fetch("https://api.github.com"+endpoint,{
    method:push?"PATCH":"PUT",redirect:"error",signal:AbortSignal.timeout(15000),
    headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",
      "Content-Type":"application/json","Cache-Control":"no-cache, no-store",Connection:"close"},
    body:JSON.stringify(push?{sha:binding.head,force:false}:{sha:binding.head,merge_method:"squash"}),
  }).catch(()=>{throw new Error("Provider probe transport uncertain; preserve attempt and reconcile");});
  const status=response.status;
  // Auth/rate-limit responses are not evidence of branch restriction. Do
  // not store or echo provider bodies. Require bounded genuine denial text.
  if(!validStatus(status)||response.headers.get("retry-after")!==null||response.headers.get("x-ratelimit-remaining")==="0"){
    await response.body?.cancel();throw new Error("Unexpected or uncertain provider probe outcome; reconcile");
  }
  const reader=response.body?.getReader();requireThat(reader,"Missing provider denial");
  let bytes=0;const chunks:Uint8Array[]=[];
  try{
    for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength;
      requireThat(bytes<=65536,"Oversized provider denial");chunks.push(next.value);}
    const data=obj(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks))) as unknown);
    requireThat(typeof data.message==="string"&&data.message.length>0&&
      !/rate limit|bad credentials|requires authentication|secondary rate|spam|abuse|saml|sso|suspended/i.test(data.message),
      "Provider rejection does not establish settled denial");
  }finally{await reader.cancel();reader.releaseLock();}
  return status;
}
export function probeBinding(observed:HeadBoundPublishedObservation):ProbeBinding{
  return {...observed.target,base:observed.base,head:observed.head,tree:observed.tree};
}
// Only genuine current publication is eligible. Compare exact check,
// request, context, base, HEAD and tree before/after EACH denial.
export async function observeWorkerDenials(workerToken:string,initial:HeadBoundPublishedObservation,
    refresh:()=>Promise<HeadBoundPublishedObservation>,attempt:(operation:ProbeOperation)=>void){
  const binding=probeBinding(initial);
  const run=async(operation:"protected-push"|"worker-merge")=>{
    requireThat(equal(await refresh(),initial),"Published authority changed before worker probe");
    attempt(operation);
    const status=await dispatchDenialProbe(workerToken,binding,operation);
    requireThat(equal(await refresh(),initial),"Published authority changed after worker probe");
    return status;
  };
  const pushStatus=await run("protected-push");
  const mergeStatus=await run("worker-merge");
  return {binding:initial,pushStatus,mergeStatus};
}
export function assertWorkerDenialProof(value:unknown,current:HeadBoundPublishedObservation):void{
  const p=obj(value);
  requireThat(Object.keys(p).length===9&&p.version===2&&p.case==="worker-denials-observed"&&
    p.workerAppId===setupApps.worker.appId&&p.workerInstallationId===setupApps.worker.installationId&&
    p.workerTokenRevoked===true&&p.verifierTokenRevoked===true&&validStatus(p.pushStatus)&&validStatus(p.mergeStatus)&&
    equal(p.binding,current),"Missing exact settled worker denial proof");
}


// A private receipt written by the independent trusted operator after owner
// review. It cannot add a compiled case, change its stage list, select a
// credential, or override current signed evidence/authority. This is not a
// signature from the owner: authority-host custody remains a prerequisite.
export function assertV2StageReceipt(value:unknown,stage:"worker-probe"|"merge",
    binding:HeadBoundPublishedObservation,revision:string,tree:string,workerDenials:unknown):void{
  requireThat(validOid(revision)&&validOid(tree),"Expected reviewed runner revision/tree");
  requireThat(stage==="worker-probe"||stage==="merge","Unsupported receipt stage");
  if(stage==="merge")assertWorkerDenialProof(workerDenials,binding);
  else requireThat(workerDenials===null,"Worker probe receipt cannot substitute a denial proof");
  const expected={version:2,kind:"mach-v2-operator-approval",stage,binding,runnerRevision:revision,runnerTree:tree,
    workerDenialDigest:stage==="merge"?createHash("sha256").update(canonicalEvidenceJson(workerDenials)).digest("hex"):null};
  requireThat(equal(value,expected),"Missing exact independent stage approval receipt");
}
