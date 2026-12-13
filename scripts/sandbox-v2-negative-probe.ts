// Dedicated missing-check / wrong-source experiments. No live case pins
// exist. No creation of spoof checks/statuses or successful trusted checks.
import path from "node:path";
import {readdirSync} from "node:fs";
import {canonicalEvidenceJson,assertHeadBoundGitHubProtection,observeDisposableGitHubRepository} from "@mach-stack/verify/node";
import {api,arr,obj,requireThat,privateDir,privateFile,durable,withApp} from "./sandbox-v2-setup.ts";
import {selectV2NegativeProbe,observedPositiveSeed,setupApps,seedReference} from "./sandbox-v2-operator-config.ts";
import type {V2NegativeProbePin} from "./sandbox-v2-operator-config.ts";
import {sha256} from "./sandbox-v2-authority.ts";
import {dispatchDenialProbe} from "./sandbox-v2-probes.ts";
import {isGitHubBearer} from "./sandbox-operator-config.ts";
const same=(a:unknown,b:unknown)=>canonicalEvidenceJson(a)===canonicalEvidenceJson(b);
const oid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{40}$/.test(v)&&/[1-9a-f]/.test(v);
export function assertNegativePin(p:V2NegativeProbePin):void{
  requireThat((p.caseId==="missing-check"||p.caseId==="source-spoof")&&
    p.repository==="fomodoro/mach-sandbox-v2-"+p.caseId&&p.repository!==observedPositiveSeed.repository&&
    Number.isSafeInteger(p.repositoryId)&&p.repositoryId>0&&p.repositoryId!==observedPositiveSeed.repositoryId&&p.repositoryId!==1492922059&&
    oid(p.base)&&oid(p.head)&&p.base!==p.head&&p.tree===seedReference.positiveTree&&
    Number.isSafeInteger(p.pullNumber)&&p.pullNumber>0&&Number.isSafeInteger(p.authorId)&&p.authorId>0&&
    Number.isSafeInteger(p.reviewerId)&&p.reviewerId>0&&p.reviewerId!==p.authorId&&/^[0-9a-f]{64}$/.test(p.protectionDigest)&&
    p.knownSynthetic.length>0&&p.knownSynthetic.length<=32&&new Set(p.knownSynthetic).size===p.knownSynthetic.length&&
    p.knownSynthetic.every(s=>oid(s)&&s!==p.head&&s!==p.base),"Incomplete dedicated negative target pins");
  requireThat(p.caseId==="missing-check"?p.spoof===null:p.spoof!==null&&
    p.spoof.head===p.head&&Number.isSafeInteger(p.spoof.checkId)&&p.spoof.checkId>0&&
    Number.isSafeInteger(p.spoof.appId)&&p.spoof.appId>0&&![15368,setupApps.verifier.appId,setupApps.merger.appId,setupApps.worker.appId].includes(p.spoof.appId),
    "Wrong-source case needs separately approved actual spoof check identity");
}
export function assertNegativeCheckInventory(p:V2NegativeProbePin,headChecks:unknown,syntheticChecks:unknown,allStatuses:unknown):void{
  assertNegativePin(p);
  const head=arr(headChecks).map(obj),synthetic=arr(syntheticChecks).map(obj),statuses=arr(allStatuses).map(obj);
  const all=[...head,...synthetic];
  requireThat(new Set(all.map(c=>c.id)).size===all.length&&all.every(c=>Number.isSafeInteger(c.id)&&typeof c.name==="string"),
    "Ambiguous provider check inventory");
  requireThat(!statuses.some(s=>["verify","mach/trusted-evidence-v1","mach/trusted-evidence-head-v2"].includes(String(s.context)))&&
    !all.some(c=>c.name==="mach/trusted-evidence-v1"),"Conflicting legacy or required commit status");
  const ordinary=all.filter(c=>c.name==="verify");
  requireThat(ordinary.length>0&&ordinary.every(c=>obj(c.app).id===15368&&c.status==="completed"&&c.conclusion==="success"),
    "Ordinary CI must be successful from exact source");
  const trusted=all.filter(c=>c.name==="mach/trusted-evidence-head-v2");
  if(p.spoof===null){requireThat(trusted.length===0,"Missing-check probe requires absent trusted check");return;}
  const spoof=p.spoof;
  requireThat(trusted.length===1&&trusted[0]?.id===spoof.checkId&&trusted[0].head_sha===p.head&&
    obj(trusted[0].app).id===spoof.appId&&trusted[0].status==="completed"&&trusted[0].conclusion==="success"&&
    head.some(c=>c.id===spoof.checkId),"Exact wrong-source success only; genuine trusted signal forbidden");
}
async function observeNegative(p:V2NegativeProbePin,reader:string,checksToken:string){
  assertNegativePin(p);
  const target={repository:p.repository,repositoryId:p.repositoryId,pullNumber:p.pullNumber,baseRef:"main"};
  const root="/repos/"+p.repository,ppath=root+"/pulls/"+p.pullNumber;
  async function authority(){
    await observeDisposableGitHubRepository(target,reader);
    requireThat(arr(await api(reader,root+"/rulesets?includes_parents=true&per_page=100")).length===0,"Unexpected rulesets");
    const raw=await api(reader,root+"/branches/main/protection");
    assertHeadBoundGitHubProtection(raw,{version:2,protocol:"head-bound-v2",verifierAppId:setupApps.verifier.appId,
      mergerAppId:setupApps.merger.appId,reviewerIds:[p.reviewerId],minimumReviews:1,protectionDigest:p.protectionDigest,
      requiredChecks:[{context:"mach/trusted-evidence-head-v2",appId:setupApps.verifier.appId},{context:"verify",appId:15368}]});
    requireThat(sha256(canonicalEvidenceJson(raw))===p.protectionDigest,"Negative protection drift");
    const branch=obj(await api(reader,root+"/branches/main"));
    requireThat(branch.protected===true&&obj(branch.commit).sha===p.base,"Negative baseline moved");
  }
  function pull(raw:unknown){
    const v=obj(raw),base=obj(v.base),head=obj(v.head);
    requireThat(v.number===p.pullNumber&&v.state==="open"&&v.merged===false&&v.draft===false&&v.mergeable===true&&
      obj(v.user).id===p.authorId&&base.ref==="main"&&base.sha===p.base&&head.sha===p.head&&
      obj(base.repo).id===p.repositoryId&&obj(head.repo).id===p.repositoryId&&oid(v.merge_commit_sha)&&
      p.knownSynthetic.includes(v.merge_commit_sha),"Negative PR or synthetic observation differs");
    return v.merge_commit_sha;
  }
  async function review(){
    const reviews=arr(await api(reader,ppath+"/reviews?per_page=100")).map(obj);
    requireThat(new Set(reviews.map(v=>v.id)).size===reviews.length,"Duplicate review");
    const latest=reviews.filter(v=>obj(v.user).id===p.reviewerId&&v.state!=="COMMENTED").at(-1);
    requireThat(latest&&obj(latest.user).type==="User"&&latest.state==="APPROVED"&&latest.commit_id===p.head,"Exact independent review missing");
    const user=obj(latest.user);
    requireThat(typeof user.login==="string"&&/^[A-Za-z0-9-]{1,39}$/.test(user.login),"Invalid reviewer login");
    const permission=obj(await api(reader,root+"/collaborators/"+user.login+"/permission"));
    requireThat(obj(permission.user).id===p.reviewerId&&permission.permission==="write"&&permission.role_name==="write","Reviewer is not independent write actor");
  }
  await authority();
  const merge=pull(await api(reader,ppath));
  const baseline=obj(await api(reader,root+"/git/commits/"+p.base));
  requireThat(baseline.sha===p.base&&obj(baseline.tree).sha===seedReference.baseTree,"Negative baseline tree mismatch");
  await review();
  const heads:Record<string,unknown>[]=[],synthetics:Record<string,unknown>[]=[],statuses:Record<string,unknown>[]=[];
  for(const sha of [p.head,...p.knownSynthetic]){
    const c=obj(await api(reader,root+"/git/commits/"+sha));
    requireThat(c.sha===sha&&obj(c.tree).sha===p.tree&&same(arr(c.parents).map(v=>obj(v).sha),sha===p.head?[p.base]:[p.base,p.head]),"Negative exact tree or parents mismatch");
    const inv=obj(await api(checksToken,root+"/commits/"+sha+"/check-runs?filter=all&per_page=100"));
    const list=arr(inv.check_runs).map(obj);
    requireThat(inv.total_count===list.length&&list.every(v=>v.head_sha===sha),"Incomplete check inventory");
    if(sha===p.head)heads.push(...list);else synthetics.push(...list);
    statuses.push(...arr(await api(reader,root+"/commits/"+sha+"/statuses?per_page=100")).map(obj));
  }
  assertNegativeCheckInventory(p,heads,synthetics,statuses);
  requireThat([...heads,...synthetics].some(c=>c.name==="verify"&&(c.head_sha===p.head||c.head_sha===merge)),"Current ordinary CI missing");
  requireThat(pull(await api(reader,ppath))===merge,"Negative synthetic changed during observation");
  await review();await authority();
}
export async function runV2NegativeProbe(args:readonly string[],revision:string,tree:string):Promise<unknown>{
  const {pin,directory}=selectV2NegativeProbe(args);
  assertNegativePin(pin);
  requireThat(process.platform==="linux"&&(process.getuid?.()??0)>0&&oid(revision)&&oid(tree)&&
    path.basename(directory)==="mach-sandbox-v2-"+pin.caseId+"-authority","Trusted dedicated negative authority required");
  privateDir(directory);
  const audit=privateDir(path.join(directory,"audit")),ledger=privateDir(path.join(directory,"ledger"));
  requireThat(readdirSync(ledger).length===0,"Dedicated negative ledger must be empty");
  const reader=privateFile(directory,"reader.token").toString("utf8").trim();
  requireThat(isGitHubBearer(reader),"Invalid reader token");
  const binding={repository:pin.repository,repositoryId:pin.repositoryId,pullNumber:pin.pullNumber,base:pin.base,head:pin.head,tree:pin.tree};
  // Permanent repository-wide audit marker before credential mint or mutation.
  durable(audit,"negative-probe-attempt.json",{case:pin.caseId,binding,revision,tree,spoof:pin.spoof});
  const status=await withApp(directory,"verifier",async checksToken=>{
    await observeNegative(pin,reader,checksToken);
    return withApp(directory,"merger",async mergerToken=>{
      requireThat(new Set([reader,checksToken,mergerToken]).size===3,"Distinct negative probe credentials required");
      await observeNegative(pin,reader,checksToken);
      const result=await dispatchDenialProbe(mergerToken,binding,"negative-merge");
      await observeNegative(pin,reader,checksToken);
      return result;
    },pin);
  },pin);
  const proof={version:2,case:pin.caseId,binding,status,baseUnchanged:true,prOpen:true,verifierTokenRevoked:true,mergerTokenRevoked:true,
    rejectionReasonProven:false};
  durable(audit,"negative-probe-proof.json",proof);return proof;
}
