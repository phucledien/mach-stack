import { createHash, randomBytes } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { canonicalEvidenceJson, prepareTrustedEvidence } from "../../domain/trusted-evidence.ts";
import type { TrustedEvidencePayload } from "../../domain/trusted-evidence.ts";
import { assertMergeContext, assertMergeRegistration, MAX_MERGE_TTL_MS, normalizeMergeRegistration,
  normalizeMergeTarget, validateMergeObservation } from "../../domain/merge-eligibility.ts";
import type { MergeObservation, MergeRegistration, MergeTarget } from "../../domain/merge-eligibility.ts";
import { verifyTrustedEvidence } from "./trusted-evidence.ts";
import { HEAD_BOUND_PROTOCOL, HEAD_BOUND_DOMAIN, normalizeHeadBoundPolicy, createHeadBoundRegistration, assertHeadBoundRegistration,
  validateHeadBoundObservation, createHeadBoundClaim, assertHeadBoundClaim } from "../../domain/merge-eligibility.ts";
import type { HeadBoundPolicy, HeadBoundRegistration, HeadBoundClaim } from "../../domain/merge-eligibility.ts";

export type MergeObserver = (target: MergeTarget) => Promise<unknown>;
export type MergeEligibility = Readonly<{
  status: "eligible-at-observation"; requestId: string; contextDigest: string;
  activeContractDigest: string; targetContractDigest: string; transitionIdentity: null;
  observed: MergeObservation; consumedAtMs: number; expiresAtMs: number;
}>;

const sha = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
function keyIdentity(key: KeyObject): string {
  if (key.type !== "public" || key.asymmetricKeyType !== "ed25519") throw new Error("Expected pinned Ed25519 public key");
  return createHash("sha256").update(key.export({ type: "spki", format: "der" })).digest("hex");
}

function ledgerRoot(directory: string): string {
  if (process.platform !== "linux" || !path.isAbsolute(directory)) throw new Error("Expected absolute trusted Linux ledger directory");
  const uid = process.getuid?.();
  const stat = lstatSync(directory);
  if (uid === undefined || !stat.isDirectory() || stat.isSymbolicLink() || stat.uid !== uid ||
      (stat.mode & 0o777) !== 0o700 || realpathSync(directory) !== path.resolve(directory)) {
    throw new Error("Expected private authority-owned ledger directory");
  }
  return path.resolve(directory);
}
function ledgerFile(root: string, requestId: string, suffix: "registered" | "consumed"): string {
  if (!/^[0-9a-f]{64}(?![\s\S])/.test(requestId)) throw new Error("Invalid request challenge");
  return path.join(root, requestId + "." + suffix + ".json");
}
function writeOnce(root: string, file: string, value: unknown): void {
  const fd = openSync(file, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
  try {
    writeFileSync(fd, canonicalEvidenceJson(value) + "\n", "utf8");
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  // Durable directory entry. Never remove or retry a partially written record.
  const dir = openSync(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try { fsyncSync(dir); } finally { closeSync(dir); }
}
function readRegistration(file: string): unknown {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.uid !== process.getuid?.() || (stat.mode & 0o777) !== 0o600 ||
        stat.nlink !== 1 || stat.size <= 0 || stat.size > 8192) {
      throw new Error("Invalid durable registration file");
    }
    const text = readFileSync(fd, "utf8");
    const value: unknown = JSON.parse(text);
    if (canonicalEvidenceJson(value) + "\n" !== text) throw new Error("Noncanonical durable registration");
    return value;
  } finally {
    closeSync(fd);
  }
}

/** Register independently chosen context before verification. The authority
 * creates the random challenge in expected, stores it once and never recycles it.
 */
export function registerMergeRequest(directory: string, targetInput: unknown, expected: unknown,
    publicKey: KeyObject, ttlMs: number): MergeRegistration {
  const root = ledgerRoot(directory);
  const target = normalizeMergeTarget(targetInput);
  const { payload } = prepareTrustedEvidence(expected, sha, keyIdentity(publicKey));
  assertMergeContext(target, payload);
  if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0 || ttlMs > MAX_MERGE_TTL_MS) throw new Error("Invalid merge request lifetime");
  const now = Date.now();
  const registration = normalizeMergeRegistration({
    version: 1, target, requestId: payload.requestId, keyId: payload.keyId,
    contextDigest: sha(canonicalEvidenceJson(payload)), issuedAtMs: now, expiresAtMs: now + ttlMs,
  });
  writeOnce(root, ledgerFile(root, payload.requestId, "registered"), registration);
  return registration;
}

/** Independent controller only. expected, active key and observer must come
 * from authority, not the candidate. No provider write or merge is performed.
 */
export async function consumeMergeEligibility(directory: string, targetInput: unknown, expected: unknown,
    evidence: unknown, currentPublicKey: KeyObject, observeCurrent: MergeObserver): Promise<MergeEligibility> {
  const root = ledgerRoot(directory);
  const target = normalizeMergeTarget(targetInput);
  const payload = verifyTrustedEvidence(expected, evidence, currentPublicKey);
  assertMergeContext(target, payload);
  const contextDigest = sha(canonicalEvidenceJson(payload));
  const registrationPath = ledgerFile(root, payload.requestId, "registered");
  const registration = assertMergeRegistration(readRegistration(registrationPath), target, payload, contextDigest, Date.now());
  const observed = validateMergeObservation(await observeCurrent(target), target, payload);
  const now = Date.now();
  // Recheck expiry and exact registration after the potentially slow provider read.
  const current = assertMergeRegistration(readRegistration(registrationPath), target, payload, contextDigest, now);
  if (canonicalEvidenceJson(registration) !== canonicalEvidenceJson(current)) throw new Error("Merge registration changed");
  const result: MergeEligibility = Object.freeze({
    status: "eligible-at-observation", requestId: payload.requestId, contextDigest,
    activeContractDigest: payload.activeContractDigest, targetContractDigest: payload.targetContractDigest,
    transitionIdentity: null, observed, consumedAtMs: now, expiresAtMs: current.expiresAtMs,
  });
  // Exclusive durable create is the concurrency boundary. A crash after this
  // point burns the request; a retry must obtain new evidence and challenge.
  writeOnce(root, ledgerFile(root, payload.requestId, "consumed"), { version: 1, ...result });
  return result;
}

// Internal native coordination for the independently operated GitHub adapter.
// A stale lock after process death deliberately blocks writes until reconciled.
export async function withGitHubCheckLock<T>(directory: string, repositoryId: number, action: () => Promise<T>): Promise<T> {
  const root = ledgerRoot(directory);
  if (!Number.isSafeInteger(repositoryId) || repositoryId <= 0) throw new Error("Invalid repository ID");
  const file = path.join(root, "github-" + repositoryId + ".lock");
  writeOnce(root, file, { version: 1, repositoryId });
  try { return await action(); }
  finally {
    unlinkSync(file);
    const dir = openSync(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try { fsyncSync(dir); } finally { closeSync(dir); }
  }
}
function githubClaimPath(root: string, repositoryId: number, mergeCommit: string): string {
  if (!Number.isSafeInteger(repositoryId) || repositoryId <= 0 ||
      !/^[0-9a-f]{40}(?![\s\S])/.test(mergeCommit)) throw new Error("Invalid GitHub publication claim key");
  return path.join(root, "github-" + repositoryId + "-" + mergeCommit + ".claim.json");
}
export function recordGitHubPublicationClaim(directory: string, repositoryId: number, mergeCommit: string, claim: unknown): void {
  const root = ledgerRoot(directory);
  writeOnce(root, githubClaimPath(root, repositoryId, mergeCommit), claim);
}
export function readGitHubPublicationClaim(directory: string, repositoryId: number, mergeCommit: string): unknown {
  const root = ledgerRoot(directory);
  return readRegistration(githubClaimPath(root, repositoryId, mergeCommit));
}


/** Internal read of the exact consumed request. The caller holds the
 * repository lock and supplies a freshly verified evidence payload. */
export function readConsumedMergeEligibility(directory: string, target: MergeTarget,
    payload: TrustedEvidencePayload): MergeEligibility {
  const root = ledgerRoot(directory);
  const digest = sha(canonicalEvidenceJson(payload));
  const registration = assertMergeRegistration(readRegistration(ledgerFile(root, payload.requestId, "registered")),
    target, payload, digest, Date.now());
  const raw = readRegistration(ledgerFile(root, payload.requestId, "consumed"));
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid consumed merge request");
  const value = raw as Record<string, unknown>;
  if (typeof value.consumedAtMs !== "number" || !Number.isSafeInteger(value.consumedAtMs) ||
      value.consumedAtMs < registration.issuedAtMs || value.consumedAtMs >= registration.expiresAtMs ||
      value.consumedAtMs > Date.now()) throw new Error("Invalid consumed merge time");
  const observed = validateMergeObservation(value.observed, target, payload);
  const eligible: MergeEligibility = {
    status: "eligible-at-observation", requestId: payload.requestId, contextDigest: digest,
    activeContractDigest: payload.activeContractDigest, targetContractDigest: payload.targetContractDigest,
    transitionIdentity: null, observed, consumedAtMs: value.consumedAtMs, expiresAtMs: registration.expiresAtMs,
  };
  if (canonicalEvidenceJson(raw) !== canonicalEvidenceJson({ version: 1, ...eligible })) {
    throw new Error("Consumed merge request context mismatch");
  }
  return eligible;
}

/** One-shot disposable experiment. Never remove this marker automatically,
 * even after a confirmed merge. It survives a lost provider response. */
export function recordDisposableMergeAttempt(directory: string, repositoryId: number, attempt: unknown): void {
  const root = ledgerRoot(directory);
  if (!Number.isSafeInteger(repositoryId) || repositoryId <= 0) throw new Error("Invalid repository ID");
  writeOnce(root, path.join(root, "github-" + repositoryId + ".disposable-merge-attempt.json"), attempt);
}


// P4d2c.1. These APIs are offline contract/ledger primitives, not a
// provider authorization endpoint. Use a fresh, independent v2 ledger.
export type HeadBoundAuthority = Readonly<{expected:unknown; publicKey:KeyObject; policy:unknown}>;
export type HeadBoundRegistrationResult = Readonly<{
  registration:HeadBoundRegistration; expected:unknown;
}>;
function headLedgerMarker(target:MergeTarget){
  return {version:2,protocol:HEAD_BOUND_PROTOCOL,repository:target.repository,repositoryId:target.repositoryId};
}
function assertHeadLedger(root:string,target:MergeTarget,initialize:boolean):void{
  const marker="head-v2.authority.json",lock="github-"+target.repositoryId+".lock";
  const names=readdirSync(root);
  if(names.length>4096)throw new Error("HEAD-bound ledger inventory exceeds bound");
  if(initialize && names.length===1 && names[0]===lock)
    writeOnce(root,path.join(root,marker),headLedgerMarker(target));
  const files=readdirSync(root);
  const claimName=new RegExp("^github-"+target.repositoryId+"-[0-9a-f]{40}\\.head-v2\\.(reserved|claim|publication|created|published|revocation|revoked|seen-[0-9a-f]{40})\\.json$");
  const attempt="github-"+target.repositoryId+".head-v2.merge-attempt.json";
  const merged="github-"+target.repositoryId+".head-v2.merged.json";
  if(!files.includes(marker)||files.some(name=>name!==marker&&name!==lock&&name!==attempt&&name!==merged&&
      !/^head-v2\.[0-9a-f]{64}\.(registered|consumed)\.json$/.test(name)&&!claimName.test(name))||
      canonicalEvidenceJson(readRegistration(path.join(root,marker)))!==canonicalEvidenceJson(headLedgerMarker(target))){
    throw new Error("Expected fresh repository-scoped HEAD-bound v2 ledger; legacy or unrelated state");
  }
}
function headRequestFile(root:string,requestId:string,suffix:"registered"|"consumed"):string{
  if(!/^[0-9a-f]{64}(?![\s\S])/.test(requestId))throw new Error("Invalid HEAD-bound request challenge");
  return path.join(root,"head-v2."+requestId+"."+suffix+".json");
}
function headClaimFile(root:string,target:MergeTarget,head:string,suffix:"reserved"|"claim"):string{
  if(!/^[0-9a-f]{40}(?![\s\S])/.test(head))throw new Error("Invalid HEAD-bound revision");
  return path.join(root,"github-"+target.repositoryId+"-"+head+".head-v2."+suffix+".json");
}
function headReservation(registration:HeadBoundRegistration){
  return {version:2,protocol:HEAD_BOUND_PROTOCOL,target:registration.target,head:registration.head,
    requestId:registration.requestId,contextDigest:registration.contextDigest};
}
function readHeadRegistration(root:string,target:MergeTarget,payload:TrustedEvidencePayload,
    policy:HeadBoundPolicy):HeadBoundRegistration{
  const registration=assertHeadBoundRegistration(readRegistration(headRequestFile(root,payload.requestId,"registered")),
    target,payload,policy,Date.now(),sha);
  if(canonicalEvidenceJson(readRegistration(headClaimFile(root,target,payload.head,"reserved")))!==
      canonicalEvidenceJson(headReservation(registration)))throw new Error("HEAD-bound reservation mismatch");
  return registration;
}
/** The authority supplies P4c expected context WITHOUT requestId.
 * Generate a fresh random request internally, before verification. Burn
 * HEAD on registration (even if later verification fails). No legacy
 * request/evidence conversion, no provider calls. */
export async function registerHeadBoundRequest(directory:string,targetInput:unknown,expectedTemplate:unknown,
    policyInput:unknown,publicKey:KeyObject,ttlMs:number):Promise<HeadBoundRegistrationResult>{
  const root=ledgerRoot(directory),target=normalizeMergeTarget(targetInput);
  const policy=normalizeHeadBoundPolicy(policyInput);
  const template:unknown=JSON.parse(canonicalEvidenceJson(expectedTemplate));
  if(template===null||typeof template!=="object"||Array.isArray(template)||Object.hasOwn(template,"requestId"))
    throw new Error("HEAD-bound registration requires a fresh authority template without requestId");
  const expected={...template,requestId:randomBytes(32).toString("hex")};
  const {payload}=prepareTrustedEvidence(expected,sha,keyIdentity(publicKey));
  assertMergeContext(target,payload);
  if(!Number.isSafeInteger(ttlMs)||ttlMs<=0||ttlMs>MAX_MERGE_TTL_MS)throw new Error("Invalid HEAD-bound request lifetime");
  return withGitHubCheckLock(root,target.repositoryId,async()=>{
    assertHeadLedger(root,target,true);
    assertHeadMergeUnspent(root,target);
    const now=Date.now();
    const registration=createHeadBoundRegistration(target,payload,policy,now,now+ttlMs,sha);
    // Reserve before registering; any partial crash burns the HEAD.
    writeOnce(root,headClaimFile(root,target,payload.head,"reserved"),headReservation(registration));
    writeOnce(root,headRequestFile(root,payload.requestId,"registered"),registration);
    return Object.freeze({registration,expected});
  });
}
async function observeHeadAuthority(root:string,target:MergeTarget,signed:unknown,
    load:()=>Promise<HeadBoundAuthority>,observe:MergeObserver){
  const initial=await load();
  const policy=normalizeHeadBoundPolicy(initial.policy);
  const payload=verifyTrustedEvidence(initial.expected,signed,initial.publicKey);
  const registration=readHeadRegistration(root,target,payload,policy);
  const startedAt=Date.now();
  const observed=validateHeadBoundObservation(await observe(target),target,payload,policy);
  const latest=await load();
  if(Date.now()<startedAt)throw new Error("HEAD-bound clock invalid during observation");
  const latestPolicy=normalizeHeadBoundPolicy(latest.policy);
  const latestPayload=verifyTrustedEvidence(latest.expected,signed,latest.publicKey);
  const current=readHeadRegistration(root,target,latestPayload,latestPolicy);
  if(Date.now()<startedAt)throw new Error("HEAD-bound clock invalid during authority refresh");
  if(canonicalEvidenceJson(current)!==canonicalEvidenceJson(registration))
    throw new Error("HEAD-bound authority changed during observation");
  return {registration,payload,observed};
}
/** Verify P4c signature, current authority, freshness and exact trusted
 * observation, then consume and claim once. Result is NOT merge permission.
 * No provider check is created or updated in this slice. */
export async function consumeHeadBoundAuthorization(directory:string,targetInput:unknown,evidence:unknown,
    load:()=>Promise<HeadBoundAuthority>,observe:MergeObserver):Promise<HeadBoundClaim>{
  const target=normalizeMergeTarget(targetInput);
  return withHeadBoundLedger(directory,target,session=>session.consume(evidence,load,observe));
}
/** Revalidate the durable claim against a fresh independent observation.
 * Only synthetic SHA may differ; both observations independently match
 * the exact registered base/HEAD/tree and ordered parents. Read-only
 * except the temporary repository lock. No publication or merge. */
export async function revalidateHeadBoundAuthorization(directory:string,targetInput:unknown,evidence:unknown,
    load:()=>Promise<HeadBoundAuthority>,observe:MergeObserver):Promise<Readonly<{claim:HeadBoundClaim;observed:MergeObservation}>>{
  const target=normalizeMergeTarget(targetInput);
  return withHeadBoundLedger(directory,target,session=>session.revalidate(evidence,load,observe));
}

// Internal native adapter session: do not export through wiring. A single
// repository lock spans consumption, provider writes and all revalidation.
// The caller must not retain the session or launch detached work.
function headMergeFile(root:string,target:MergeTarget,kind:"merge-attempt"|"merged"):string{
  return path.join(root,"github-"+target.repositoryId+".head-v2."+kind+".json");
}
function assertHeadMergeUnspent(root:string,target:MergeTarget):void{
  const files=readdirSync(root);
  if(files.includes(path.basename(headMergeFile(root,target,"merge-attempt")))||
     files.includes(path.basename(headMergeFile(root,target,"merged"))))
    throw new Error("HEAD-bound repository merge attempt spent; stop and reconcile");
}
type HeadAuthorityLoader=()=>Promise<HeadBoundAuthority>;
type PublicationRecordKind="publication"|"created"|"published"|"revocation"|"revoked";
type HeadLedgerSession=Readonly<{
  consume:(evidence:unknown,load:HeadAuthorityLoader,observe:MergeObserver)=>Promise<HeadBoundClaim>;
  revalidate:(evidence:unknown,load:HeadAuthorityLoader,observe:MergeObserver)=>Promise<Readonly<{claim:HeadBoundClaim;observed:MergeObservation}>>;
  history:(claim:HeadBoundClaim,mergeCommit:string)=>readonly string[];
  record:(head:string,kind:PublicationRecordKind,value:unknown)=>void;
  read:(head:string,kind:PublicationRecordKind)=>unknown;
  has:(head:string,kind:PublicationRecordKind)=>boolean;
  assertMergeUnspent:()=>void;
  recordMergeAttempt:(value:unknown)=>void;
  recordMerged:(value:unknown)=>void;
  assertClaimForRevocation:(head:string,requestId:string,contextDigest:string,expiresAtMs:number,externalId:string,policyDigest:string)=>void;
}>;
export async function withHeadBoundLedger<T>(directory:string,target:MergeTarget,
    action:(session:HeadLedgerSession)=>Promise<T>):Promise<T>{
  const root=ledgerRoot(directory);
  const file=(head:string,kind:PublicationRecordKind|string)=>{
    if(!/^[0-9a-f]{40}(?![\s\S])/.test(head))throw new Error("Invalid HEAD-bound revision");
    return path.join(root,"github-"+target.repositoryId+"-"+head+".head-v2."+kind+".json");
  };
  return withGitHubCheckLock(root,target.repositoryId,async()=>{
    assertHeadLedger(root,target,false);
    let active=true;
    const ensure=()=>{if(!active)throw new Error("HEAD-bound ledger session closed");};
    const has=(head:string,kind:PublicationRecordKind)=>{ensure();return readdirSync(root).includes(path.basename(file(head,kind)));};
    const session:HeadLedgerSession={
      async consume(evidence,load,observe){
        ensure();
        assertHeadMergeUnspent(root,target);
        const signed:unknown=JSON.parse(canonicalEvidenceJson(evidence));
        const {registration,payload,observed}=await observeHeadAuthority(root,target,signed,load,observe);
        ensure();
        const claim=createHeadBoundClaim(registration,observed,Date.now());
        const claimFile=headClaimFile(root,target,payload.head,"claim");
        const consumedFile=headRequestFile(root,payload.requestId,"consumed");
        if(readdirSync(root).includes(path.basename(claimFile))&&!readdirSync(root).includes(path.basename(consumedFile)))
          throw new Error("HEAD-bound claim has missing consumed record; stop and reconcile");
        writeOnce(root,consumedFile,claim);
        writeOnce(root,claimFile,claim);
        return claim;
      },
      async revalidate(evidence,load,observe){
        ensure();
        const signed:unknown=JSON.parse(canonicalEvidenceJson(evidence));
        const {registration,payload,observed}=await observeHeadAuthority(root,target,signed,load,observe);
        ensure();
        const claim=assertHeadBoundClaim(readRegistration(headClaimFile(root,target,payload.head,"claim")),
          registration,payload,Date.now());
        const consumed=readRegistration(headRequestFile(root,payload.requestId,"consumed"));
        if(canonicalEvidenceJson(consumed)!==canonicalEvidenceJson(claim))throw new Error("HEAD-bound consumption mismatch");
        if(has(payload.head,"revocation")||has(payload.head,"revoked"))throw new Error("HEAD-bound claim revoked or revocation uncertain");
        return Object.freeze({claim,observed});
      },
      history(claim,mergeCommit){
        ensure();
        const head=claim.registration.head;
        const prefix="github-"+target.repositoryId+"-"+head+".head-v2.seen-";
        const names=readdirSync(root).filter(n=>n.startsWith(prefix));
        if(names.length>32)throw new Error("HEAD-bound synthetic history exceeds bound");
        const record=(revision:string)=>({version:2,protocol:HEAD_BOUND_PROTOCOL,target,head,
          requestId:claim.registration.requestId,contextDigest:claim.registration.contextDigest,mergeCommit:revision});
        const revisions=names.map(n=>{
          const revision=n.slice(prefix.length,-5);
          if(!/^[0-9a-f]{40}(?![\s\S])/.test(revision)||
            canonicalEvidenceJson(readRegistration(path.join(root,n)))!==canonicalEvidenceJson(record(revision)))
            throw new Error("Invalid durable synthetic observation");
          return revision;
        });
        for(const revision of [claim.observed.mergeCommit,mergeCommit]){
          if(!/^[0-9a-f]{40}(?![\s\S])/.test(revision)||revision===head||revision===claim.registration.base)
            throw new Error("Invalid synthetic history revision");
          if(!revisions.includes(revision)){
            if(revisions.length>=32)throw new Error("HEAD-bound synthetic history exceeds bound");
            writeOnce(root,file(head,"seen-"+revision),record(revision));
            revisions.push(revision);
          }
        }
        return Object.freeze(revisions.sort());
      },
      assertClaimForRevocation(head,requestId,contextDigest,expiresAtMs,externalId,policyDigest){
        ensure();
        // Revocation is a denial operation and must remain possible after
        // expiry/key rotation. No fresh evidence is required to revoke.
        // Still require the exact durable claim, consumption and reservation.
        const registration=readRegistration(headRequestFile(root,requestId,"registered"));
        if(registration===null||typeof registration!=="object"||Array.isArray(registration))
          throw new Error("Invalid HEAD-bound revocation registration");
        const reg=registration as Record<string,unknown>;
        const {contextDigest:storedDigest,...fields}=reg;
        if(reg.version!==2||reg.protocol!==HEAD_BOUND_PROTOCOL||
          canonicalEvidenceJson(reg.target)!==canonicalEvidenceJson(target)||reg.head!==head||
          reg.requestId!==requestId||reg.expiresAtMs!==expiresAtMs||reg.policyDigest!==policyDigest||storedDigest!==contextDigest||
          sha(HEAD_BOUND_DOMAIN+canonicalEvidenceJson(fields))!==contextDigest)
          throw new Error("HEAD-bound revocation registration mismatch");
        const claim=readRegistration(headClaimFile(root,target,head,"claim"));
        if(claim===null||typeof claim!=="object"||Array.isArray(claim))
          throw new Error("Invalid HEAD-bound revocation claim");
        const c=claim as Record<string,unknown>;
        if(c.version!==2||c.protocol!==HEAD_BOUND_PROTOCOL||c.status!=="head-claimed-at-observation"||
          c.externalId!==externalId||canonicalEvidenceJson(c.registration)!==canonicalEvidenceJson(registration)||
          canonicalEvidenceJson(readRegistration(headRequestFile(root,requestId,"consumed")))!==canonicalEvidenceJson(claim)||
          canonicalEvidenceJson(readRegistration(headClaimFile(root,target,head,"reserved")))!==
            canonicalEvidenceJson({version:2,protocol:HEAD_BOUND_PROTOCOL,target,head,requestId,contextDigest}))
          throw new Error("HEAD-bound revocation claim mismatch");
      },
      assertMergeUnspent(){ensure();assertHeadMergeUnspent(root,target);},
      recordMergeAttempt(value){ensure();assertHeadMergeUnspent(root,target);writeOnce(root,headMergeFile(root,target,"merge-attempt"),value);},
      recordMerged(value){ensure();readRegistration(headMergeFile(root,target,"merge-attempt"));writeOnce(root,headMergeFile(root,target,"merged"),value);},
      record(head,kind,value){ensure();writeOnce(root,file(head,kind),value);},
      read(head,kind){ensure();return readRegistration(file(head,kind));},
      has,
    };
    try{return await action(session);}finally{active=false;}
  });
}
