import { canonicalEvidenceJson } from "./trusted-evidence.ts";
import type { TrustedEvidencePayload } from "./trusted-evidence.ts";

export type MergeTarget = Readonly<{
  repository: string; repositoryId: number; pullNumber: number; baseRef: string;
}>;
export type MergeObservation = Readonly<{
  target: MergeTarget; headRepositoryId: number; state: "open";
  draft: false; mergeable: true; reviewsSatisfied: true;
  base: string; currentBase: string; head: string; headTree: string;
  mergeCommit: string; mergeTree: string; mergeParents: readonly string[];
}>;
export type MergeRegistration = Readonly<{
  version: 1; target: MergeTarget; requestId: string; keyId: string;
  contextDigest: string; issuedAtMs: number; expiresAtMs: number;
}>;
export const MAX_MERGE_TTL_MS = 60 * 60 * 1000;
const hex = /^[0-9a-f]{64}(?![\s\S])/;
const oid = /^(?:[0-9a-f]{40}|[0-9a-f]{64})(?![\s\S])/;
const repositoryName = /^[a-z0-9][a-z0-9-]{0,63}\/[a-z0-9][a-z0-9-]{0,63}(?![\s\S])/;

function record(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}
function positive(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
function matches(value: unknown, regex: RegExp): value is string {
  return typeof value === "string" && regex.test(value);
}
function branchRef(value: unknown): value is string {
  return typeof value === "string" && value.length <= 128 && !value.includes("..") &&
    value.split("/").every(segment => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*(?![\s\S])/.test(segment) &&
      !segment.endsWith(".") && !segment.endsWith(".lock"));
}
function commit(value: unknown, width: number): value is string {
  return matches(value, oid) && value.length === width && /[1-9a-f]/.test(value);
}

export function normalizeMergeTarget(value: unknown): MergeTarget {
  if (!record(value, ["repository", "repositoryId", "pullNumber", "baseRef"]) ||
      !matches(value.repository, repositoryName) || !positive(value.repositoryId) ||
      !positive(value.pullNumber) || !branchRef(value.baseRef)) {
    throw new Error("Invalid independent merge target");
  }
  return Object.freeze({ repository: value.repository, repositoryId: value.repositoryId,
    pullNumber: value.pullNumber, baseRef: value.baseRef });
}

export function assertMergeContext(target: MergeTarget, payload: TrustedEvidencePayload): void {
  if (target.repository !== payload.project || payload.base === payload.head ||
      !commit(payload.base, 40) || !commit(payload.head, 40) || !commit(payload.tree, 40) ||
      payload.activeContractDigest !== payload.targetContractDigest || payload.transitionIdentity !== null) {
    throw new Error("Unsupported or mismatched merge context");
  }
}

export function normalizeMergeRegistration(value: unknown): MergeRegistration {
  if (!record(value, ["version", "target", "requestId", "keyId", "contextDigest", "issuedAtMs", "expiresAtMs"]) ||
      value.version !== 1 || !matches(value.requestId, hex) || !matches(value.keyId, hex) ||
      !matches(value.contextDigest, hex) || !positive(value.issuedAtMs) || !positive(value.expiresAtMs) ||
      value.expiresAtMs <= value.issuedAtMs || value.expiresAtMs - value.issuedAtMs > MAX_MERGE_TTL_MS) {
    throw new Error("Invalid merge request registration");
  }
  return { version: 1, target: normalizeMergeTarget(value.target), requestId: value.requestId,
    keyId: value.keyId, contextDigest: value.contextDigest, issuedAtMs: value.issuedAtMs, expiresAtMs: value.expiresAtMs };
}

export function assertMergeRegistration(value: unknown, target: MergeTarget, payload: TrustedEvidencePayload,
    contextDigest: string, now: number): MergeRegistration {
  const registration = normalizeMergeRegistration(value);
  if (!positive(now) || now < registration.issuedAtMs || now >= registration.expiresAtMs) {
    throw new Error("Merge request expired or clock invalid");
  }
  if (registration.requestId !== payload.requestId || registration.keyId !== payload.keyId ||
      registration.contextDigest !== contextDigest ||
      canonicalEvidenceJson(registration.target) !== canonicalEvidenceJson(target)) {
    throw new Error("Merge request context mismatch");
  }
  return registration;
}

// The port must be implemented by the independent controller, never the worker.
export function validateMergeObservation(value: unknown, target: MergeTarget,
    payload: TrustedEvidencePayload): MergeObservation {
  if (!record(value, ["target", "headRepositoryId", "state", "draft", "mergeable", "reviewsSatisfied",
      "base", "currentBase", "head", "headTree", "mergeCommit", "mergeTree", "mergeParents"]) ||
      canonicalEvidenceJson(normalizeMergeTarget(value.target)) !== canonicalEvidenceJson(target) ||
      value.headRepositoryId !== target.repositoryId || value.state !== "open" || value.draft !== false ||
      value.mergeable !== true || value.reviewsSatisfied !== true ||
      value.base !== payload.base || value.currentBase !== payload.base || value.head !== payload.head ||
      value.headTree !== payload.tree || value.mergeTree !== payload.tree || !commit(value.mergeCommit, 40) ||
      value.mergeCommit === payload.head || value.mergeCommit === payload.base ||
      !Array.isArray(value.mergeParents) || value.mergeParents.length !== 2 ||
      value.mergeParents[0] !== payload.base || value.mergeParents[1] !== payload.head) {
    throw new Error("Current PR is not eligible for the verified merge tree");
  }
  return Object.freeze({
    target, headRepositoryId: target.repositoryId, state: "open", draft: false, mergeable: true,
    reviewsSatisfied: true, base: payload.base, currentBase: payload.base, head: payload.head,
    headTree: payload.tree, mergeCommit: value.mergeCommit, mergeTree: payload.tree,
    mergeParents: Object.freeze([payload.base, payload.head]),
  });
}


// P4d2c.1: separate, inactive HEAD-bound contract. V1 functions above
// remain unchanged. No provider publication or merge operation here.
export const HEAD_BOUND_PROTOCOL = "head-bound-v2" as const;
export const HEAD_BOUND_CHECK_NAME = "mach/trusted-evidence-head-v2" as const;
export const HEAD_BOUND_DOMAIN = "mach/head-authorization/v2\0";
export type HeadBoundPolicy = Readonly<{
  version: 2; protocol: typeof HEAD_BOUND_PROTOCOL;
  verifierAppId: number; mergerAppId: number; reviewerIds: readonly number[];
  minimumReviews: number; protectionDigest: string;
  requiredChecks: readonly Readonly<{context:string; appId:number}>[];
}>;
export type HeadBoundRegistration = Readonly<{
  version:2; protocol:typeof HEAD_BOUND_PROTOCOL; target:MergeTarget;
  base:string; head:string; tree:string; verifierRevision:string; requestId:string;
  keyId:string; evidenceDigest:string; policyDigest:string;
  activeContractDigest:string; targetContractDigest:string; requiredPlanDigest:string;
  issuedAtMs:number; expiresAtMs:number; contextDigest:string;
}>;
export type HeadBoundClaim = Readonly<{
  version:2; protocol:typeof HEAD_BOUND_PROTOCOL; status:"head-claimed-at-observation";
  registration:HeadBoundRegistration; observed:MergeObservation;
  consumedAtMs:number; externalId:string;
}>;
export function normalizeHeadBoundPolicy(input:unknown):HeadBoundPolicy {
  const value:unknown=JSON.parse(canonicalEvidenceJson(input));
  if(!record(value,["version","protocol","verifierAppId","mergerAppId","reviewerIds","minimumReviews","protectionDigest","requiredChecks"]) ||
      value.version!==2 || value.protocol!==HEAD_BOUND_PROTOCOL ||
      !positive(value.verifierAppId) || !positive(value.mergerAppId) || value.verifierAppId===value.mergerAppId ||
      !positive(value.minimumReviews) || value.minimumReviews>6 || !Array.isArray(value.reviewerIds) ||
      value.reviewerIds.length>64 || value.reviewerIds.length<value.minimumReviews ||
      !value.reviewerIds.every(positive) || new Set(value.reviewerIds).size!==value.reviewerIds.length ||
      !matches(value.protectionDigest,hex) || !Array.isArray(value.requiredChecks) ||
      value.requiredChecks.length<2 || value.requiredChecks.length>32){
    throw new Error("Invalid HEAD-bound v2 authority policy");
  }
  const verifierAppId=value.verifierAppId,mergerAppId=value.mergerAppId;
  const seen=new Set<string>();
  const requiredChecks=value.requiredChecks.map((item:unknown)=>{
    if(!record(item,["context","appId"]) || !matches(item.context,/^[A-Za-z0-9_./ -]{1,128}(?![\s\S])/) ||
      !positive(item.appId) || item.appId===mergerAppId || seen.has(item.context) ||
      item.context==="mach/trusted-evidence-v1" ||
      (item.context===HEAD_BOUND_CHECK_NAME && item.appId!==verifierAppId)){
      throw new Error("Invalid HEAD-bound required check policy");
    }
    seen.add(item.context);
    return Object.freeze({context:item.context,appId:item.appId});
  }).sort((a,b)=>a.context<b.context?-1:a.context>b.context?1:0);
  if(!seen.has(HEAD_BOUND_CHECK_NAME))throw new Error("Missing HEAD-bound v2 required check");
  const reviewerIds=(value.reviewerIds as number[]).slice().sort((a,b)=>a-b);
  return Object.freeze({version:2,protocol:HEAD_BOUND_PROTOCOL,verifierAppId,mergerAppId,
    reviewerIds:Object.freeze(reviewerIds),minimumReviews:value.minimumReviews,
    protectionDigest:value.protectionDigest,requiredChecks:Object.freeze(requiredChecks)});
}
export function createHeadBoundRegistration(target:MergeTarget,payload:TrustedEvidencePayload,
    policy:HeadBoundPolicy,issuedAtMs:number,expiresAtMs:number,digest:(text:string)=>string):HeadBoundRegistration{
  assertMergeContext(target,payload);
  if(!positive(issuedAtMs)||!positive(expiresAtMs)||expiresAtMs<=issuedAtMs||
      expiresAtMs-issuedAtMs>MAX_MERGE_TTL_MS)throw new Error("Invalid HEAD-bound registration lifetime");
  const context={version:2 as const,protocol:HEAD_BOUND_PROTOCOL,target,
    base:payload.base,head:payload.head,tree:payload.tree,verifierRevision:payload.verifierRevision,
    requestId:payload.requestId,keyId:payload.keyId,evidenceDigest:digest(canonicalEvidenceJson(payload)),
    policyDigest:digest(canonicalEvidenceJson(policy)),activeContractDigest:payload.activeContractDigest,
    targetContractDigest:payload.targetContractDigest,requiredPlanDigest:payload.requiredPlanDigest,
    issuedAtMs,expiresAtMs};
  return Object.freeze({...context,contextDigest:digest(HEAD_BOUND_DOMAIN+canonicalEvidenceJson(context))});
}
export function assertHeadBoundRegistration(input:unknown,target:MergeTarget,payload:TrustedEvidencePayload,
    policy:HeadBoundPolicy,now:number,digest:(text:string)=>string):HeadBoundRegistration{
  if(input===null||typeof input!=="object"||Array.isArray(input))throw new Error("Invalid HEAD-bound registration");
  const value=input as Record<string,unknown>;
  if(!positive(value.issuedAtMs)||!positive(value.expiresAtMs)||!positive(now)||
      now<value.issuedAtMs||now>=value.expiresAtMs)throw new Error("HEAD-bound request expired or clock invalid");
  const expected=createHeadBoundRegistration(target,payload,policy,value.issuedAtMs,value.expiresAtMs,digest);
  if(canonicalEvidenceJson(input)!==canonicalEvidenceJson(expected))throw new Error("HEAD-bound registration context mismatch");
  return expected;
}
// The independent observer must validate actual v2 protection, reviews,
// actor restrictions and stable provider reads. This port is not a raw
// GitHub response and must never be implemented by a coding worker.
export function validateHeadBoundObservation(input:unknown,target:MergeTarget,payload:TrustedEvidencePayload,
    policy:HeadBoundPolicy):MergeObservation{
  if(!record(input,["observation","protectionDigest"])||input.protectionDigest!==policy.protectionDigest)
    throw new Error("HEAD-bound protection observation mismatch");
  return validateMergeObservation(input.observation,target,payload);
}
export function createHeadBoundClaim(registration:HeadBoundRegistration,observed:MergeObservation,
    consumedAtMs:number):HeadBoundClaim{
  if(!positive(consumedAtMs)||consumedAtMs<registration.issuedAtMs||consumedAtMs>=registration.expiresAtMs)
    throw new Error("HEAD-bound claim expired or clock invalid");
  return Object.freeze({version:2,protocol:HEAD_BOUND_PROTOCOL,status:"head-claimed-at-observation",
    registration,observed,consumedAtMs,
    externalId:"mach:head-v2:"+registration.requestId+":"+registration.contextDigest});
}
export function assertHeadBoundClaim(input:unknown,registration:HeadBoundRegistration,payload:TrustedEvidencePayload,
    now:number):HeadBoundClaim{
  if(input===null||typeof input!=="object"||Array.isArray(input))throw new Error("Invalid HEAD-bound claim");
  const value=input as Record<string,unknown>;
  if(!positive(value.consumedAtMs)||!positive(now)||value.consumedAtMs>now||now>=registration.expiresAtMs)
    throw new Error("HEAD-bound claim expired or clock invalid");
  const observed=validateMergeObservation(value.observed,registration.target,payload);
  const expected=createHeadBoundClaim(registration,observed,value.consumedAtMs);
  if(canonicalEvidenceJson(input)!==canonicalEvidenceJson(expected))throw new Error("HEAD-bound claim context mismatch");
  return expected;
}
