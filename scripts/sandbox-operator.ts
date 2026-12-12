import { createHash, createPrivateKey, createPublicKey, randomBytes, sign } from "node:crypto";
import { execFileSync } from "node:child_process";
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { requiredVerificationPlan } from "@mach-stack/create-mach/node";
import { issueTrustedEvidence, registerMergeRequest, publishGitHubTrustedCheck, mergeGitHubDisposableCandidate, observeDisposableGitHubRepository, githubTransportError, revokeGitHubTrustedCheck } from "@mach-stack/verify/node";
import { sandbox, sandboxTarget, checkPolicy, mergePolicy, protectedInputs, approvedBlobs, assertSandboxArgs, exactPermissions, isGitHubBearer, confirmedDenial, assertConfirmedDenialLedger, candidateMergeIdentity, stalePublication, staleRevocationExpectation, assertStalePublicationLedger } from "./sandbox-operator-config.ts";
import type { SandboxCandidate } from "./sandbox-operator-config.ts";

const gitExecutable = "/usr/bin/git", dockerExecutable = "/usr/bin/docker";
const checkout = fileURLToPath(new URL("../", import.meta.url));
const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const repoPath = "/repos/" + sandbox.repository;
function requireThat(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
function obj(input: unknown): Record<string, unknown> {
  requireThat(input !== null && typeof input === "object" && !Array.isArray(input), "Expected provider object");
  return input as Record<string, unknown>;
}
function arr(input: unknown): unknown[] {
  requireThat(Array.isArray(input) && input.length < 100, "Incomplete provider inventory");
  return input;
}
function privateDirectory(directory: string): string {
  const s = lstatSync(directory);
  requireThat(path.isAbsolute(directory) && realpathSync(directory) === path.resolve(directory) &&
    s.isDirectory() && !s.isSymbolicLink() && s.uid === process.getuid?.() && (s.mode & 0o777) === 0o700,
    "Expected canonical mode-0700 operator directory");
  return path.resolve(directory);
}
function secret(directory: string, name: string): Buffer {
  const fd = openSync(path.join(directory,name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const s = fstatSync(fd);
    requireThat(s.isFile() && s.uid === process.getuid?.() && s.nlink === 1 &&
      (s.mode & 0o077) === 0 && s.size > 0 && s.size <= 32768, "Expected private bounded operator file: " + name);
    return readFileSync(fd);
  } finally { closeSync(fd); }
}
function durable(directory: string, name: string, data: unknown): void {
  const fd = openSync(path.join(directory,name), constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
  try { writeFileSync(fd, JSON.stringify(data,null,2) + "\n"); fsyncSync(fd); } finally { closeSync(fd); }
  const d = openSync(directory,constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try { fsyncSync(d); } finally { closeSync(d); }
}
function git(args: string[]): Buffer {
  return execFileSync(gitExecutable, ["--no-pager","--no-replace-objects", "-c","core.fsmonitor=false","-c","protocol.allow=never",...args], {
    env: { PATH:"/usr/bin:/bin", LC_ALL:"C", GIT_CONFIG_NOSYSTEM:"1", GIT_CONFIG_GLOBAL:"/dev/null",
      GIT_TERMINAL_PROMPT:"0", GIT_NO_LAZY_FETCH:"1", GIT_OPTIONAL_LOCKS:"0" },
    timeout:10000, maxBuffer:2*1024*1024, stdio:["ignore","pipe","pipe"],
  });
}
const text = (args: string[]) => git(args).toString("utf8").trim();
function operatorRevision(): string {
  requireThat(text(["-C",checkout,"status","--porcelain","--untracked-files=all"]) === "", "Operator checkout must be clean and independently reviewed");
  const revision = text(["-C",checkout,"rev-parse","HEAD"]);
  requireThat(/^[0-9a-f]{40}$/.test(revision),"Invalid verifier revision");
  return revision;
}
function approvedContract(repository: string, image: string) {
  const g = (...args: string[]) => ["--git-dir="+repository,...args];
  requireThat(text(g("rev-parse","--is-bare-repository")) === "true" &&
    text(g("rev-parse","--is-shallow-repository")) === "false" &&
    text(g("rev-parse",sandbox.base+"^{tree}")) === sandbox.baseTree,"Unapproved baseline object tree");
  for (const candidate of [sandbox.positive,sandbox.negative]) {
    requireThat(text(g("rev-parse",candidate.head+"^{tree}")) === candidate.tree,"Unapproved candidate object tree");
    requireThat(text(g("diff","--name-only",sandbox.base,candidate.head,"--")) === "internal/domain/quote.go",
      "Disposable candidate changes outside exact reviewed implementation file");
  }
  const hashes: Record<string,string> = {};
  for (const [file,blob] of Object.entries(approvedBlobs)) {
    requireThat(text(g("rev-parse",sandbox.base+":"+file)) === blob,"Approved input identity mismatch: "+file);
    const content = git(g("cat-file","blob",blob));
    requireThat(createHash("sha1").update("blob "+content.length+"\0").update(content).digest("hex") === blob,
      "Approved blob content mismatch");
    hashes[file]=digest(content);
  }
  const requiredManifest = requiredVerificationPlan({ language:"go",preset:"backend" }).manifest;
  const expectedGates = [
    {id:"go-build",argv:["go","build","-buildvcs=false","./..."],cwd:".",timeoutMs:120000},
    {id:"go-test",argv:["go","test","-buildvcs=false","./..."],cwd:".",timeoutMs:120000},
  ];
  requireThat(requiredManifest.version===1 && requiredManifest.gates.length===expectedGates.length &&
    requiredManifest.gates.every((gate,i)=>{
      const expected=expectedGates[i];
      return expected!==undefined && gate.id===expected.id && gate.cwd===expected.cwd &&
        gate.timeoutMs===expected.timeoutMs && JSON.stringify(gate.argv)===JSON.stringify(expected.argv);
    }),"Built-in required plan changed");
  const trees = new Set<string>([".github","specs","internal/app","internal/infrastructure","cmd"]);
  return { version:1,project:sandbox.repository,ownershipPolicy:{version:1,project:sandbox.repository,revision:sandbox.base,
    rules:protectedInputs.map(file=>({path:file,kind:trees.has(file)?"tree":"file",owner:"fomodoro/mach-authority"}))},
    policyDigest:hashes["mach.architect.json"], requirementsDigest:hashes["specs/quote.md"],
    acceptanceDigest:digest(JSON.stringify({ test:hashes["internal/app/http_test.go"], module:hashes["go.mod"],
      workflow:hashes[".github/workflows/verify.yml"], gates:hashes["mach.gates.json"] })),
    capabilitiesDigest:digest("[]"), requiredManifest,image,profile:"go-backend-v1" };
}

type Method = "GET" | "POST" | "PUT" | "DELETE";
async function api(credential: string, endpoint: string, method: Method = "GET", body?: unknown): Promise<{ status:number; data:unknown }> {
  const response=await fetch("https://api.github.com"+endpoint,{
    method,redirect:"error",signal:AbortSignal.timeout(15000),
    headers:{Authorization:"Bearer "+credential,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",
      "Content-Type":"application/json","Cache-Control":"no-cache, no-store",Connection:"close"},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  }).catch((error:unknown)=>{throw githubTransportError(method,endpoint,error);});
  if(response.headers.get("link")?.includes('rel="next"')) {
    await response.body?.cancel(); throw new Error("Incomplete provider response");
  }
  if(response.status===204) return {status:204,data:null};
  const stream=response.body?.getReader();
  requireThat(stream,"Missing provider response");
  const chunks:Uint8Array[]=[];let size=0;
  try{
    for(;;){const next=await stream.read();if(next.done)break;size+=next.value.byteLength;
      requireThat(size<=2*1024*1024,"Provider response exceeds limit");chunks.push(next.value);}
    return {status:response.status,data:JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks))) as unknown};
  }finally{await stream.cancel();stream.releaseLock();}
}
async function get(credential:string,endpoint:string):Promise<unknown>{
  const result=await api(credential,endpoint);
  requireThat(result.status===200,"GitHub read failed: HTTP "+result.status+" "+endpoint);
  return result.data;
}
type App = typeof sandbox.verifier | typeof sandbox.merger;
async function mint(directory:string,filename:string,app:App):Promise<string>{
  const key=createPrivateKey(secret(directory,filename));
  requireThat(key.asymmetricKeyType==="rsa","Expected RSA GitHub App key");
  const b64=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString("base64url");
  const now=Math.floor(Date.now()/1000);
  const input=b64({alg:"RS256",typ:"JWT"})+"."+b64({iss:String(app.appId),iat:now-60,exp:now+540});
  const jwt=input+"."+sign("RSA-SHA256",Buffer.from(input),key).toString("base64url");
  const installation=obj(await get(jwt,repoPath+"/installation"));
  requireThat(installation.id===app.installationId && installation.app_id===app.appId &&
    installation.suspended_at===null && exactPermissions(installation.permissions,app.permissions),"App installation or permission mismatch");
  const result=await api(jwt,"/app/installations/"+app.installationId+"/access_tokens","POST",{
    repository_ids:[sandbox.repositoryId],permissions:Object.fromEntries(Object.entries(app.permissions).filter(([name])=>name!=="metadata")),
  });
  requireThat(result.status===201,"GitHub installation mint failed: HTTP "+result.status);
  const minted=obj(result.data);
  requireThat(isGitHubBearer(minted.token),"Invalid installation token");
  const token=minted.token;
  try{
    requireThat(exactPermissions(minted.permissions,app.permissions),"Minted permission mismatch");
    const repos=obj(await get(token,"/installation/repositories?per_page=100"));
    const list=arr(repos.repositories);
    requireThat(repos.total_count===1 && list.length===1 && obj(list[0]).id===sandbox.repositoryId &&
      obj(list[0]).full_name===sandbox.repository,"Minted repository scope mismatch");
    return token;
  }catch(error){await revoke(token);throw error;}
}
async function revoke(token:string):Promise<void>{
  requireThat((await api(token,"/installation/token","DELETE")).status===204,"Temporary App token revocation not confirmed");
}
async function currentBase(reader:string):Promise<string>{
  const ref=obj(await get(reader,repoPath+"/git/ref/heads/main"));
  const value=obj(ref.object);
  requireThat(ref.ref==="refs/heads/main" && value.type==="commit" && typeof value.sha==="string","Invalid base ref");
  return value.sha;
}
async function protection(reader:string):Promise<string>{
  await observeDisposableGitHubRepository(sandboxTarget(sandbox.positive),reader);
  requireThat(arr(await get(reader,repoPath+"/rulesets?includes_parents=true&per_page=100")).length===0,"Rulesets outside approved scope");
  const p=obj(await get(reader,repoPath+"/branches/main/protection"));
  const checks=obj(p.required_status_checks), reviews=obj(p.required_pull_request_reviews), restrictions=obj(p.restrictions);
  const required=arr(checks.checks).map(obj);
  requireThat(checks.strict===true && required.length===2 &&
    mergePolicy.requiredChecks.every(e=>required.filter(x=>x.context===e.context && x.app_id===e.appId).length===1) &&
    arr(checks.contexts).length===2 && mergePolicy.requiredChecks.every(e=>arr(checks.contexts).includes(e.context)),
    "Required check policy mismatch");
  requireThat(arr(restrictions.users).length===0 && arr(restrictions.teams).length===0 &&
    arr(restrictions.apps).length===1 && obj(arr(restrictions.apps)[0]).id===sandbox.merger.appId,
    "Sole merger App restriction missing");
  requireThat(obj(p.enforce_admins).enabled===true && obj(p.block_creations).enabled===true &&
    obj(p.allow_force_pushes).enabled===false && obj(p.allow_deletions).enabled===false && obj(p.lock_branch).enabled===false &&
    reviews.dismiss_stale_reviews===true && reviews.require_last_push_approval===true &&
    reviews.required_approving_review_count===1,"Protection or review policy changed");
  for(const k of ["bypass_pull_request_allowances","dismissal_restrictions"]){
    if(reviews[k]!==undefined && reviews[k]!==null){
      const a=obj(reviews[k]);requireThat(["users","teams","apps"].every(n=>arr(a[n]).length===0),"Unsafe review allowance");
    }
  }
  return digest(JSON.stringify(p));
}
async function candidatePreflight(reader:string,checksToken:string,c:SandboxCandidate,positive:boolean):Promise<string>{
  requireThat(await currentBase(reader)===sandbox.base,"Sandbox baseline moved");
  const p=obj(await get(reader,repoPath+"/pulls/"+c.pullNumber));
  const base=obj(p.base),head=obj(p.head);
  requireThat(p.number===c.pullNumber && p.state==="open" && p.draft===false && p.merged===false && p.mergeable===true &&
    obj(p.user).id===sandbox.authorId &&
    base.ref==="main" && base.sha===sandbox.base && head.sha===c.head &&
    obj(base.repo).id===sandbox.repositoryId && obj(head.repo).id===sandbox.repositoryId,"Candidate revision changed");
  const merge=candidateMergeIdentity(p.merge_commit_sha,c);
  // Include historical reviewed merge SHA(s) in the no-trusted-check inventory.
  const revisions=[...new Set([c.head,c.merge,merge,...(positive?[confirmedDenial.observedMerge]:[])])];
  for(const sha of revisions){
    const commit=obj(await get(reader,repoPath+"/git/commits/"+sha));
    requireThat(commit.sha===sha && obj(commit.tree).sha===c.tree,"Candidate tree changed");
    if(sha!==c.head){
      const parents=arr(commit.parents);
      requireThat(parents.length===2 && obj(parents[0]).sha===sandbox.base && obj(parents[1]).sha===c.head,"Merge parents changed");
    }
  }
  const reviews=arr(await get(reader,repoPath+"/pulls/"+c.pullNumber+"/reviews?per_page=100")).map(obj);
  if(positive){
    const latest=reviews.filter(v=>obj(v.user).id===sandbox.reviewerId && v.state!=="COMMENTED").at(-1);
    requireThat(latest && obj(latest.user).type==="User" && latest.state==="APPROVED" && latest.commit_id===c.head,
      "Exact independent review missing");
  }
  const ordinary:Record<string,unknown>[]=[];
  for(const sha of revisions){
    const inventory=obj(await get(checksToken,repoPath+"/commits/"+sha+"/check-runs?filter=all&per_page=100"));
    const list=arr(inventory.check_runs).map(obj);
    requireThat(inventory.total_count===list.length && list.every(v=>v.head_sha===sha),"Incomplete check inventory");
    requireThat(!list.some(v=>v.name==="mach/trusted-evidence-v1"),"Existing trusted check; reconcile, do not rerun");
    if(sha===c.head || sha===merge)ordinary.push(...list.filter(v=>v.name==="verify"));
    const statuses=arr(await get(reader,repoPath+"/commits/"+sha+"/statuses?per_page=100")).map(obj);
    requireThat(!statuses.some(v=>v.context==="verify"||v.context==="mach/trusted-evidence-v1"),"Conflicting required status");
  }
  requireThat(ordinary.length>0 && ordinary.every(v=>obj(v.app).id===15368 && v.status==="completed" &&
    v.conclusion===(positive?"success":"failure")),"Ordinary CI control not confirmed");
  const latest=obj(await get(reader,repoPath+"/pulls/"+c.pullNumber));
  requireThat(latest.state==="open" && latest.merged===false && obj(latest.head).sha===c.head &&
    obj(latest.base).sha===sandbox.base && latest.merge_commit_sha===merge &&
    await currentBase(reader)===sandbox.base,"Candidate moved during preflight");
  return merge;
}
// Cleanup only. No merger credential, evidence key, gate execution,
// registration, success publication, merge request or branch update.
async function reconcileStale(directory:string,ledger:string,verifierRevision:string):Promise<void>{
  const read=(name:string):unknown=>JSON.parse(secret(ledger,name).toString("utf8")) as unknown;
  const old=stalePublication;
  assertStalePublicationLedger(read("sandbox-publication.json"),
    read("github-"+sandbox.repositoryId+".disposable-merge-attempt.json"));
  const names=readdirSync(ledger);
  requireThat(!names.includes("sandbox-merged-proof.json") &&
    !names.includes("sandbox-stale-reconciliation-attempt.json") &&
    !names.includes("sandbox-stale-reconciliation-proof.json"),
    "Existing merge/reconciliation result; stop and inspect, never delete markers");
  const reader=secret(directory,"reader.token").toString("utf8").trim();
  requireThat(isGitHubBearer(reader),"Invalid reader token");
  const checksToken=await mint(directory,"verifier.pem",sandbox.verifier);
  try{
    const before=await currentBase(reader);
    const target=sandboxTarget(sandbox.positive);
    durable(ledger,"sandbox-stale-reconciliation-attempt.json",{version:1,target,verifierRevision,
      requestId:old.requestId,mergeCommit:old.mergeCommit,checkId:old.checkId,baseBefore:before});
    // Exact durable claim is loaded and matched under the repository lock
    // by the adapter, then the provider check is re-read before/after PATCH.
    const revoked=await revokeGitHubTrustedCheck(ledger,target,old.mergeCommit,
      {readToken:reader,checksToken},staleRevocationExpectation());
    requireThat(revoked.checkId===old.checkId && revoked.mergeCommit===old.mergeCommit,
      "Unexpected revocation result");
    // Persist the observed revocation even if later branch observation or
    // token cleanup fails. It is not a statement about provider races.
    durable(ledger,"sandbox-stale-reconciliation-proof.json",{...revoked,requestId:old.requestId,
      appId:old.appId,verifierRevision});
    console.log(JSON.stringify({...revoked,requestId:old.requestId,appId:old.appId}));
    const after=await currentBase(reader);
    const pull=obj(await get(reader,repoPath+"/pulls/1"));
    console.log(JSON.stringify({case:"reconciliation-provider-state",baseBefore:before,baseAfter:after,
      prState:pull.state,merged:pull.merged,mergeAttempted:false}));
  }finally{
    await revoke(checksToken);
    console.log(JSON.stringify({case:"verifier-token-revocation",confirmed:true}));
  }
}

export async function runSandboxOperator(args:readonly string[]):Promise<void>{
  const {mode,directory:raw}=assertSandboxArgs(args);
  requireThat(process.platform==="linux" && (process.getuid?.()??0)>0,"Trusted non-root Linux authority required");
  const directory=privateDirectory(raw);
  requireThat(!directory.startsWith(path.resolve(checkout)+"/") && directory!==path.resolve(checkout),"Authority files must be outside checkout");
  const ledger=privateDirectory(path.join(directory,"ledger"));
  if(mode==="reconcile-stale"){
    const verifierRevision=operatorRevision();
    requireThat(secret(directory,"verifier-revision").toString("utf8").trim()===verifierRevision,
      "Operator checkout differs from independently pinned reviewed revision");
    return reconcileStale(directory,ledger,verifierRevision);
  }
  const workspaceParent=privateDirectory(path.join(directory,"stage"));
  const repository=privateDirectory(path.join(directory,"objects.git"));
  const image=secret(directory,"image-id").toString("utf8").trim();
  requireThat(/^sha256:[0-9a-f]{64}$/.test(image),"Expected reviewed local image ID");
  const verifierRevision=operatorRevision();
  requireThat(secret(directory,"verifier-revision").toString("utf8").trim()===verifierRevision,
    "Operator checkout differs from independently pinned reviewed revision");
  const contract=approvedContract(repository,image);
  const privateKey=createPrivateKey(secret(directory,"evidence.pem"));
  requireThat(privateKey.asymmetricKeyType==="ed25519","Expected separate Ed25519 evidence key");
  const publicKey=createPublicKey(privateKey);
  const reader=secret(directory,"reader.token").toString("utf8").trim();
  requireThat(isGitHubBearer(reader),"Invalid reader token");
  const infrastructure={repository,workspaceParent,gitExecutable,dockerExecutable};
  const expected=(c:SandboxCandidate)=>({version:1,project:sandbox.repository,base:sandbox.base,head:c.head,tree:c.tree,
    verifierRevision,requestId:randomBytes(32).toString("hex"),activeContract:contract,targetContract:structuredClone(contract),
    transitionIdentity:null,approvals:[]});
  const emit=(event:unknown)=>console.log(JSON.stringify(event));
  function validateRecovery(protectionDigest:string):void {
    const read=(name:string):unknown=>JSON.parse(secret(ledger,name).toString("utf8")) as unknown;
    assertConfirmedDenialLedger(readdirSync(ledger),read("sandbox-exercise-attempt.json"),
      read("sandbox-missing-check-proof.json"),read("sandbox-negative-isolated-proof.json"),image,protectionDigest);
  }
  if(mode==="exercise")requireThat(readdirSync(ledger).length===0,"Existing exercise ledger; stop and reconcile");
  if(mode==="resume")validateRecovery(confirmedDenial.protectionDigest);
  const checkToken=await mint(directory,"verifier.pem",sandbox.verifier);
  let checkRevocationAttempted=false;
  let mergeToken:string|undefined;
  try{
    const protectionDigest=await protection(reader);
    if(mode==="resume")validateRecovery(protectionDigest);
    await candidatePreflight(reader,checkToken,sandbox.negative,false);
    await candidatePreflight(reader,checkToken,sandbox.positive,true);
    // Verification-only needs no provider credential during local execution.
    // Confirm cleanup before entering the synchronous Docker gate sequence.
    if(mode==="verify"){
      checkRevocationAttempted=true;
      await revoke(checkToken);
      emit({case:"verifier-token-revocation",confirmed:true});
    }
    const negative=issueTrustedEvidence(expected(sandbox.negative),infrastructure,privateKey);
    requireThat(negative.status==="not-issued" && negative.observation.status==="executed" &&
      negative.observation.report.status==="failed" &&
      JSON.stringify(negative.observation.report.gates.map(g=>[g.id,g.status]))===JSON.stringify([["go-build","passed"],["go-test","failed"]]),
      "Negative isolated control did not fail as expected");
    const negativeProof={case:"negative-isolated",head:sandbox.negative.head,tree:sandbox.negative.tree,evidenceIssued:false,
      image,verifierRevision,protectionDigest,gates:negative.observation.report.gates.map(g=>({id:g.id,status:g.status,exitCode:g.exitCode}))};
    emit(negativeProof);
    const positive=expected(sandbox.positive);
    if(mode==="verify"){
      const result=issueTrustedEvidence(positive,infrastructure,privateKey);
      requireThat(result.status==="issued","Positive isolated control did not issue evidence");
      emit({case:"positive-isolated",head:positive.head,tree:positive.tree,evidenceIssued:true,checkOrMergeWrites:false,
        gates:result.evidence.payload.gates});
      return;
    }
    mergeToken=await mint(directory,"merger.pem",sandbox.merger);
    // No second negative PUT for a recovered, settled rejection.
    requireThat(await protection(reader)===protectionDigest,"Protection changed during experiment");
    await candidatePreflight(reader,checkToken,sandbox.positive,true);
    if(mode==="exercise"){
      durable(ledger,"sandbox-exercise-attempt.json",{version:1,repository:sandbox.repository,verifierRevision,
        base:sandbox.base,head:positive.head,tree:positive.tree,requestId:positive.requestId,protectionDigest,image,
        verifierAppId:sandbox.verifier.appId,mergerAppId:sandbox.merger.appId,reviewerId:sandbox.reviewerId});
      durable(ledger,"sandbox-negative-isolated-proof.json",negativeProof);
      const probe=await api(mergeToken,repoPath+"/pulls/1/merge","PUT",{sha:positive.head,merge_method:"squash"});
      const observedBase=await currentBase(reader);
      const pull=obj(await get(reader,repoPath+"/pulls/1"));
      requireThat([403,405,409,422].includes(probe.status) && observedBase===sandbox.base && pull.state==="open" &&
        pull.merged===false,"Missing-check provider rejection unconfirmed; stop actor and reconcile");
      const denial={case:"missing-trusted-check-provider-probe",status:probe.status,baseBefore:sandbox.base,
        baseAfter:observedBase,head:positive.head,prOpen:true};
      durable(ledger,"sandbox-missing-check-proof.json",denial);emit(denial);
    }
    requireThat(await protection(reader)===protectionDigest,"Protection changed during experiment");
    const selectedMerge=await candidatePreflight(reader,checkToken,sandbox.positive,true);
    if(mode==="resume"){
      validateRecovery(protectionDigest);
      requireThat(positive.requestId!==confirmedDenial.requestId,"Recovery must use a fresh request");
      // Permanent one-shot recovery marker, before registration/publication.
      // Original attempt/proofs are retained unchanged. A second resume fails.
      durable(ledger,"sandbox-resume-attempt.json",{version:1,repository:sandbox.repository,
        oldRequestId:confirmedDenial.requestId,requestId:positive.requestId,verifierRevision,
        base:sandbox.base,head:positive.head,tree:positive.tree,mergeCommit:selectedMerge,image,protectionDigest});
      durable(ledger,"sandbox-resume-negative-proof.json",negativeProof);
      emit({case:"confirmed-denial-reconciled",oldRequestId:confirmedDenial.requestId,
        requestId:positive.requestId,mergeCommit:selectedMerge,negativeProbeRepeated:false});
    }
    const target=sandboxTarget(sandbox.positive);
    registerMergeRequest(ledger,target,positive,publicKey,30*60*1000);
    const issued=issueTrustedEvidence(positive,infrastructure,privateKey);
    requireThat(issued.status==="issued","Positive isolated control did not issue evidence");
    durable(ledger,"sandbox-positive-evidence.json",issued.evidence);
    // Authority and settings are frozen by the independent operator for the
    // entire experiment; the API still reloads and checks the pinned context.
    const load=async()=>({expected:positive,publicKey});
    const tokens={readToken:reader,checksToken:checkToken,mergeToken};
    // Refresh before publication, but do not silently switch the selected
    // synthetic revision once the authorization attempt has been started.
    requireThat(await protection(reader)===protectionDigest,"Protection changed before publication");
    requireThat(await candidatePreflight(reader,checkToken,sandbox.positive,true)===selectedMerge,
      "Synthetic merge revision changed before publication; stop and reconcile");
    const published=await publishGitHubTrustedCheck(ledger,target,checkPolicy,tokens,issued.evidence,load,selectedMerge);
    durable(ledger,"sandbox-publication.json",published);emit(published);
    const merged=await mergeGitHubDisposableCandidate(ledger,target,checkPolicy,mergePolicy,tokens,issued.evidence,load);
    durable(ledger,"sandbox-merged-proof.json",merged);emit(merged);
  }finally{
    // Attempt both revocations even if one fails; never print credentials.
    try{if(mergeToken)await revoke(mergeToken);}finally{if(!checkRevocationAttempted)await revoke(checkToken);}
  }
}
if(process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  runSandboxOperator(process.argv.slice(2)).catch(error=>{
    // Provider data and candidate diagnostic streams are never echoed.
    console.error("Sandbox operator stopped: "+(error instanceof Error?error.message:"unknown failure"));
    process.exitCode=1;
  });
}
