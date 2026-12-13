// Fixed sandbox authority observation. No candidate creation, token mint or
// provider mutation. The GraphQL POST is a fixed read-only query.
import {createHash} from "node:crypto";
import {canonicalEvidenceJson,assertHeadBoundGitHubProtection} from "@mach-stack/verify/node";
import type {HeadBoundPolicy} from "@mach-stack/verify/node";
import {api,arr,obj,repoIdentity,requireThat} from "./sandbox-v2-setup.ts";
import {observedPositiveSeed as target,observedV2ProtectionDigest,setupApps} from "./sandbox-v2-operator-config.ts";
const root="/repos/"+target.repository;
export const sha256=(v:string|Buffer)=>createHash("sha256").update(v).digest("hex");
export function v2Policy(reviewerId:number):HeadBoundPolicy{
  requireThat(Number.isSafeInteger(reviewerId)&&reviewerId>0,"Expected reviewed immutable reviewer ID");
  return {version:2,protocol:"head-bound-v2",verifierAppId:setupApps.verifier.appId,mergerAppId:setupApps.merger.appId,
    reviewerIds:[reviewerId],minimumReviews:1,protectionDigest:observedV2ProtectionDigest,
    requiredChecks:[{context:"mach/trusted-evidence-head-v2",appId:setupApps.verifier.appId},{context:"verify",appId:15368}]};
}
export async function observeV2Authority(reader:string,reviewerPin?:number){
  repoIdentity(await api(reader,root));
  const settings=obj(await api(reader,"/graphql","POST",{
    query:"query MachV2Settings($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { databaseId nameWithOwner autoMergeAllowed squashMergeAllowed } }",
    variables:{owner:"fomodoro",name:"mach-sandbox-v2-positive"},
  }));
  requireThat(settings.errors===undefined||(Array.isArray(settings.errors)&&settings.errors.length===0),"GraphQL settings query failed");
  const repo=obj(obj(settings.data).repository);
  requireThat(repo.databaseId===target.repositoryId&&repo.nameWithOwner===target.repository&&
    repo.autoMergeAllowed===false&&repo.squashMergeAllowed===true,"Unsupported merge settings");
  requireThat(arr(await api(reader,root+"/rulesets?includes_parents=true&per_page=100")).length===0,"Unexpected rulesets");
  const permission=obj(await api(reader,root+"/collaborators/hnat1504/permission"));
  const user=obj(permission.user);
  requireThat(user.login==="hnat1504"&&user.type==="User"&&typeof user.id==="number"&&Number.isSafeInteger(user.id)&&user.id>0&&
    permission.permission==="write"&&permission.role_name==="write"&&(reviewerPin===undefined||user.id===reviewerPin),
    "Independent human reviewer identity or role changed");
  const policy=v2Policy(user.id);
  const raw=await api(reader,root+"/branches/main/protection");
  assertHeadBoundGitHubProtection(raw,policy);
  requireThat(sha256(canonicalEvidenceJson(raw))===policy.protectionDigest,"Protection snapshot differs from reviewed digest");
  const base=obj(await api(reader,root+"/branches/main"));
  requireThat(base.protected===true&&obj(base.commit).sha===target.baseCommit,"Baseline or protection changed");
  const commit=obj(await api(reader,root+"/git/commits/"+target.baseCommit));
  requireThat(commit.sha===target.baseCommit&&obj(commit.tree).sha===target.baseTree,"Baseline tree changed");
  // Inventory is observational, not an assertion that administrators cannot
  // change policy. The owner must review custody of all privileged actors.
  const actors=arr(await api(reader,root+"/collaborators?affiliation=all&per_page=100")).map(value=>{
    const a=obj(value),p=obj(a.permissions);
    requireThat(typeof a.login==="string"&&typeof a.id==="number"&&Number.isSafeInteger(a.id)&&
      typeof a.role_name==="string"&&["pull","triage","push","maintain","admin"].every(k=>typeof p[k]==="boolean"),"Incomplete effective collaborator inventory");
    return {login:a.login,id:a.id,role:a.role_name,admin:p.admin,maintain:p.maintain,push:p.push};
  });
  requireThat(new Set(actors.map(a=>a.id)).size===actors.length&&
    actors.some(a=>a.id===user.id&&a.role==="write"&&a.push===true&&a.admin===false&&a.maintain===false),
    "Reviewer missing or privileged in effective inventory");
  // Re-read protection and protected base after the inventory.
  requireThat(sha256(canonicalEvidenceJson(await api(reader,root+"/branches/main/protection")))===policy.protectionDigest&&
    obj(obj(await api(reader,root+"/branches/main")).commit).sha===target.baseCommit,"Authority changed during read");
  return {policy,reviewer:{login:"hnat1504",id:user.id,role:"write"},actors,repositoryId:target.repositoryId,
    base:target.baseCommit,baseTree:target.baseTree,autoMergeAllowed:false,squashMergeAllowed:true,
    providerWrites:false,liveStagesEnabled:false};
}
