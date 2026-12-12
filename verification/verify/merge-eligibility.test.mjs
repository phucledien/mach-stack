import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerMergeRequest, consumeMergeEligibility, registerHeadBoundRequest, consumeHeadBoundAuthorization, revalidateHeadBoundAuthorization } from "../../packages/mach-verify/src/wiring.ts";
import { normalizeHeadBoundPolicy, HEAD_BOUND_CHECK_NAME, HEAD_BOUND_DOMAIN } from "../../packages/mach-verify/src/domain/merge-eligibility.ts";
import { canonicalEvidenceJson, EVIDENCE_DOMAIN, prepareTrustedEvidence } from "../../packages/mach-verify/src/domain/trusted-evidence.ts";

// The new durable ledger is a Linux authority-host boundary; existing local
// verification must remain usable on other platforms. CI runs Linux.
const linuxTest = (name, fn) => test(name, { skip: process.platform !== "linux" ? "Linux ledger boundary" : false }, fn);
const sha = value => createHash("sha256").update(value).digest("hex");
const base = "a".repeat(40), head = "b".repeat(40), tree = "c".repeat(40);
const target = { repository: "acme/app", repositoryId: 123, pullNumber: 42, baseRef: "main" };
const contract = { version: 1, project: target.repository, ownershipPolicy: {
  version: 1, project: target.repository, revision: base, rules: [{ path: "specs", kind: "tree", owner: "acme/security" }],
}, policyDigest: sha("policy"), requirementsDigest: sha("requirements"), acceptanceDigest: sha("acceptance"),
capabilitiesDigest: sha("none"), image: "sha256:" + sha("image"), profile: "plain-v1",
requiredManifest: { version: 1, gates: [
  { id: "test", argv: ["sh", "-c", "true"], cwd: ".", timeoutMs: 1000 },
] } };
const expected = () => ({ version: 1, project: target.repository, base, head, tree, verifierRevision: "d".repeat(40),
  requestId: randomBytes(32).toString("hex"), activeContract: structuredClone(contract),
  targetContract: structuredClone(contract), transitionIdentity: null, approvals: [] });
const state = { target, headRepositoryId: target.repositoryId, state: "open", draft: false, mergeable: true,
  reviewsSatisfied: true, base, currentBase: base, head, headTree: tree,
  mergeCommit: "e".repeat(40), mergeTree: tree, mergeParents: [base, head] };
function envelope(context, keys) {
  const keyId = sha(keys.publicKey.export({ type: "spki", format: "der" }));
  const { payload } = prepareTrustedEvidence(context, sha, keyId);
  return { payload, signature: sign(null, Buffer.from(EVIDENCE_DOMAIN + canonicalEvidenceJson(payload)), keys.privateKey).toString("hex") };
}
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "mach-merge-"));
  chmodSync(root, 0o700);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const keys = generateKeyPairSync("ed25519");
  const context = expected();
  const evidence = envelope(context, keys);
  const register = (ttl = 60_000) => registerMergeRequest(root, target, context, keys.publicKey, ttl);
  const consume = (observer = async () => state, options = {}) => consumeMergeEligibility(root,
    options.target ?? target, options.context ?? context, options.evidence ?? evidence, options.key ?? keys.publicKey, observer);
  return { root, keys, context, evidence, register, consume };
}

linuxTest("one request is bound to one PR, exact verified merge tree and active key", async t => {
  const f = fixture(t);
  await assert.rejects(f.consume());
  const registration = f.register();
  assert.equal(registration.requestId, f.context.requestId);
  assert.equal(registration.expiresAtMs - registration.issuedAtMs, 60_000);
  assert.throws(() => f.register());
  const result = await f.consume(async requested => {
    assert.deepEqual(requested, target);
    return state;
  });
  assert.equal(result.status, "eligible-at-observation");
  assert.equal(result.observed.mergeTree, tree);
  assert.equal(result.activeContractDigest, result.targetContractDigest);
  assert.equal(result.transitionIdentity, null);
  assert.deepEqual(readdirSync(f.root).sort(), [f.context.requestId + ".consumed.json", f.context.requestId + ".registered.json"]);
  await assert.rejects(f.consume(), /EEXIST/);
});
linuxTest("stale or incomplete provider observations do not consume a valid request", async t => {
  const f = fixture(t); f.register();
  for (const update of [
    { target: { ...target, repositoryId: 124 } }, { target: { ...target, pullNumber: 43 } },
    { target: { ...target, baseRef: "other" } }, { headRepositoryId: 124 },
    { state: "closed" }, { draft: true }, { mergeable: null }, { mergeable: false },
    { reviewsSatisfied: false }, { base: "f".repeat(40) }, { currentBase: "f".repeat(40) },
    { head: "f".repeat(40) }, { headTree: "f".repeat(40) }, { mergeTree: "f".repeat(40) },
    { mergeCommit: head }, { mergeParents: [head, base] }, { mergeParents: [base, head, tree] },
    { extra: true },
  ]) await assert.rejects(f.consume(async () => ({ ...state, ...update })));
  await assert.rejects(f.consume(async () => { throw new Error("provider unavailable"); }));
  assert.deepEqual(readdirSync(f.root), [f.context.requestId + ".registered.json"]);
  assert.equal((await f.consume()).status, "eligible-at-observation");
});
linuxTest("signature, registered PR, current contract and active key must all match before reading provider", async t => {
  const f = fixture(t); f.register();
  let calls = 0;
  const observe = async () => { calls++; return state; };
  const other = generateKeyPairSync("ed25519");
  await assert.rejects(f.consume(observe, { key: other.publicKey }));
  await assert.rejects(f.consume(observe, { key: other.publicKey, evidence: envelope(f.context, other) }));
  await assert.rejects(f.consume(observe, { evidence: { ...f.evidence, signature: "0".repeat(128) } }));
  await assert.rejects(f.consume(observe, { target: { ...target, pullNumber: 99 } }));
  const changed = structuredClone(f.context);
  changed.activeContract.requirementsDigest = sha("new");
  changed.targetContract = structuredClone(changed.activeContract);
  await assert.rejects(f.consume(observe, { context: changed, evidence: envelope(changed, f.keys) }));
  await assert.rejects(f.consume(observe, { context: { ...f.context, transitionIdentity: sha("transition") } }));
  assert.equal(calls, 0);
  assert.equal((await f.consume(observe)).status, "eligible-at-observation");
});
linuxTest("expiry is checked both before and after provider observation; invalid clocks fail closed", async t => {
  const f = fixture(t);
  let now = 1_800_000_000_000;
  t.mock.method(Date, "now", () => now);
  f.register(1000);
  now -= 1;
  await assert.rejects(f.consume(), /clock invalid/);
  now += 2;
  await assert.rejects(f.consume(async () => { now += 1000; return state; }), /expired/);
  await assert.rejects(f.consume(), /expired/);
  assert.deepEqual(readdirSync(f.root), [f.context.requestId + ".registered.json"]);
});
linuxTest("corrupt registration, symlink or nonprivate ledger and partial spent file fail closed", async t => {
  const f = fixture(t); f.register();
  const file = join(f.root, f.context.requestId + ".registered.json");
  const originalDir = join(f.root, "linked");
  symlinkSync(f.root, originalDir);
  assert.throws(() => registerMergeRequest(originalDir, target, expected(), f.keys.publicKey, 1000));
  chmodSync(f.root, 0o755);
  await assert.rejects(f.consume(), /private/);
  chmodSync(f.root, 0o700);
  writeFileSync(join(f.root, f.context.requestId + ".consumed.json"), "", { mode: 0o600 });
  await assert.rejects(f.consume(), /EEXIST/);
  writeFileSync(file, "{", "utf8");
  await assert.rejects(f.consume());
  const other = join(f.root, "other");
  mkdirSync(other, { mode: 0o700 });
  symlinkSync(file, join(other, f.context.requestId + ".registered.json"));
  await assert.rejects(consumeMergeEligibility(other, target, f.context, f.evidence, f.keys.publicKey, async () => state));
});

linuxTest("two separate controllers sharing a durable ledger can consume only once, even after restart", async t => {
  const f = fixture(t); f.register();
  const moduleUrl = new URL("../../packages/mach-verify/src/wiring.ts", import.meta.url).href;
  const source = 'import { createPublicKey } from "node:crypto"; import { readFileSync } from "node:fs"; ' +
    'import { consumeMergeEligibility } from ' + JSON.stringify(moduleUrl) + '; ' +
    'const x=JSON.parse(readFileSync(0,"utf8")); try { await consumeMergeEligibility(x.root,x.target,x.context,x.evidence,createPublicKey(x.key),async()=>x.state); process.exitCode=0; } catch(e) { if(e.code!=="EEXIST"){console.error(e);process.exitCode=1;} else process.exitCode=23; }';
  const input = JSON.stringify({ root: f.root, target, context: f.context, evidence: f.evidence,
    key: f.keys.publicKey.export({ type: "spki", format: "pem" }), state });
  const run = () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", source], { stdio: ["pipe", "ignore", "pipe"] });
    let errors = "";
    child.stderr.on("data", chunk => { errors += chunk; });
    child.once("error", reject);
    child.once("close", code => code === 0 || code === 23 ? resolve(code) : reject(new Error(errors)));
    child.stdin.end(input);
  });
  assert.deepEqual((await Promise.all([run(), run()])).sort((a, b) => a - b), [0, 23]);
  assert.equal(await run(), 23);
});


// V2 is intentionally a separate, inactive contract. These are signed
// fixtures, not provider observations or proof of live authorization.
const headPolicy=()=>({version:2,protocol:"head-bound-v2",verifierAppId:617,mergerAppId:618,
  reviewerIds:[31,17],minimumReviews:1,protectionDigest:sha("independent-protection"),
  requiredChecks:[{context:"verify",appId:15368},{context:HEAD_BOUND_CHECK_NAME,appId:617}]});
function headFixture(t){
  const f=fixture(t);
  const {requestId:ignored,...template}=f.context;
  const policy=headPolicy();
  const register=(options={})=>registerHeadBoundRequest(f.root,options.target??target,
    options.template??template,options.policy??policy,options.key??f.keys.publicKey,options.ttl??60_000);
  return {...f,template,policy,register};
}
async function registeredHead(t,options={}){
  const f=headFixture(t),result=await f.register(options);
  const signed=envelope(result.expected,f.keys);
  const authority={expected:result.expected,publicKey:f.keys.publicKey,policy:f.policy};
  const observe=async()=>({observation:state,protectionDigest:f.policy.protectionDigest});
  const consume=(overrides={})=>consumeHeadBoundAuthorization(f.root,overrides.target??target,overrides.evidence??signed,
    overrides.load??(async()=>authority),overrides.observe??observe);
  const revalidate=(overrides={})=>revalidateHeadBoundAuthorization(f.root,overrides.target??target,overrides.evidence??signed,
    overrides.load??(async()=>authority),overrides.observe??observe);
  return {...f,...result,signed,authority,consume,revalidate};
}

test("HEAD-bound authority policy is exact, canonical and source-pinned",()=>{
  const p=headPolicy(),normalized=normalizeHeadBoundPolicy(p);
  assert.deepEqual(normalized.reviewerIds,[17,31]);
  assert.deepEqual(normalizeHeadBoundPolicy({...p,reviewerIds:[17,31],requiredChecks:[...p.requiredChecks].reverse()}),normalized);
  for(const patch of [
    {version:1},{protocol:"synthetic-v1"},{verifierAppId:p.mergerAppId},{minimumReviews:0},{minimumReviews:3},
    {reviewerIds:[17,17]},{reviewerIds:[0]},{reviewerIds:Array(2)},{protectionDigest:"none"},
    {requiredChecks:[p.requiredChecks[0]]},{requiredChecks:[p.requiredChecks[1]]},
    {requiredChecks:[...p.requiredChecks,p.requiredChecks[0]]},
    {requiredChecks:[p.requiredChecks[0],{context:HEAD_BOUND_CHECK_NAME,appId:999}]},
    {requiredChecks:[p.requiredChecks[1],{context:"verify",appId:p.mergerAppId}]},
    {requiredChecks:[...p.requiredChecks,{context:"mach/trusted-evidence-v1",appId:p.verifierAppId}]},
    {unexpected:true},
  ])assert.throws(()=>normalizeHeadBoundPolicy({...p,...patch}));
});
linuxTest("HEAD-bound v2 registers fresh challenge and binds complete exact context, then consumes and claims once",async t=>{
  const f=await registeredHead(t);
  const {contextDigest,...fields}=f.registration;
  assert.equal(contextDigest,sha(HEAD_BOUND_DOMAIN+canonicalEvidenceJson(fields)));
  assert.equal(f.registration.version,2);
  assert.equal(f.registration.protocol,"head-bound-v2");
  assert.notEqual(f.registration.requestId,f.context.requestId);
  assert.equal(f.registration.evidenceDigest,sha(canonicalEvidenceJson(f.signed.payload)));
  assert.equal(f.registration.policyDigest,sha(canonicalEvidenceJson(normalizeHeadBoundPolicy(f.policy))));
  assert.deepEqual(f.registration.target,target);
  assert.equal(f.registration.base,base);
  assert.equal(f.registration.head,head);
  assert.equal(f.registration.tree,tree);
  assert.equal(f.registration.expiresAtMs-f.registration.issuedAtMs,60_000);
  assert.equal(f.registration.requiredPlanDigest,f.signed.payload.requiredPlanDigest);
  assert.equal(f.registration.keyId,f.signed.payload.keyId);
  await assert.rejects(f.revalidate());
  const claim=await f.consume();
  assert.equal(claim.status,"head-claimed-at-observation");
  assert.equal(claim.externalId,"mach:head-v2:"+f.registration.requestId+":"+contextDigest);
  assert.deepEqual(claim.registration,f.registration);
  assert.deepEqual(claim.observed,state);
  assert.deepEqual(readdirSync(f.root).sort(),[
    "head-v2.authority.json","head-v2."+f.registration.requestId+".registered.json",
    "head-v2."+f.registration.requestId+".consumed.json",
    "github-123-"+head+".head-v2.reserved.json","github-123-"+head+".head-v2.claim.json",
  ].sort());
  await assert.rejects(f.consume(),/EEXIST/);
  const refreshed=await f.revalidate({observe:async()=>({observation:{...state,mergeCommit:"f".repeat(40)},protectionDigest:f.policy.protectionDigest})});
  assert.deepEqual(refreshed.claim,claim);
  assert.equal(refreshed.observed.mergeCommit,"f".repeat(40));
  assert.equal(refreshed.claim.observed.mergeCommit,state.mergeCommit);
});
linuxTest("HEAD reservation is permanent across PR, base, policy, key and expiry; new candidate HEAD only",async t=>{
  const f=await registeredHead(t);
  await assert.rejects(f.register(),/EEXIST/);
  await assert.rejects(f.register({target:{...target,pullNumber:43}}),/EEXIST/);
  await assert.rejects(f.register({target:{...target,baseRef:"release"}}),/EEXIST/);
  await assert.rejects(f.register({template:{...f.template,base:"f".repeat(40)}}),/EEXIST/);
  await assert.rejects(f.register({policy:{...f.policy,protectionDigest:sha("new")}}),/EEXIST/);
  await assert.rejects(f.register({key:generateKeyPairSync("ed25519").publicKey}),/EEXIST/);
  t.mock.method(Date,"now",()=>f.registration.expiresAtMs+1);
  await assert.rejects(f.register(),/EEXIST/);
  const next=await f.register({template:{...f.template,head:"9".repeat(40)}});
  assert.notEqual(next.registration.requestId,f.registration.requestId);
  assert.equal(next.registration.head,"9".repeat(40));
});
linuxTest("legacy request/evidence/ledger cannot be converted to v2 or used as v2 claim",async t=>{
  const legacy=fixture(t);legacy.register();await legacy.consume();
  const {requestId:ignored,...template}=legacy.context;
  await assert.rejects(registerHeadBoundRequest(legacy.root,target,template,headPolicy(),legacy.keys.publicKey,1000),/v2 ledger/);
  const f=headFixture(t);
  await assert.rejects(f.register({template:f.context}),/without requestId/);
  const v=await f.register();
  const load=async()=>({expected:v.expected,publicKey:f.keys.publicKey,policy:f.policy});
  const observe=async()=>({observation:state,protectionDigest:f.policy.protectionDigest});
  await assert.rejects(consumeHeadBoundAuthorization(f.root,target,f.evidence,load,observe));
  await assert.rejects(consumeHeadBoundAuthorization(f.root,target,f.evidence,
    async()=>({expected:f.context,publicKey:f.keys.publicKey,policy:f.policy}),observe));
  await assert.rejects(consumeMergeEligibility(f.root,target,v.expected,envelope(v.expected,f.keys),f.keys.publicKey,async()=>state));
  assert.equal((await consumeHeadBoundAuthorization(f.root,target,envelope(v.expected,f.keys),load,observe)).status,"head-claimed-at-observation");
});
linuxTest("v2 rejects wrong PR, base, HEAD, trees, parents, review, protection, signature and authority changes",async t=>{
  const f=await registeredHead(t);
  const observed=observation=>async()=>({observation,protectionDigest:f.policy.protectionDigest});
  for(const update of [
    {target:{...target,pullNumber:43}},{target:{...target,baseRef:"release"}},{headRepositoryId:124},
    {state:"closed"},{draft:true},{mergeable:null},{reviewsSatisfied:false},{base:"f".repeat(40)},
    {currentBase:"f".repeat(40)},{head:"f".repeat(40)},{headTree:"f".repeat(40)},{mergeTree:"f".repeat(40)},
    {mergeCommit:head},{mergeParents:[head,base]},{mergeParents:[base,head,tree]},{extra:true},
  ])await assert.rejects(f.consume({observe:observed({...state,...update})}));
  await assert.rejects(f.consume({target:{...target,pullNumber:43}}));
  await assert.rejects(f.consume({observe:async()=>({observation:state,protectionDigest:sha("changed")})}));
  await assert.rejects(f.consume({observe:async()=>{throw new Error("provider unavailable")}}));
  await assert.rejects(f.consume({evidence:{...f.signed,signature:"0".repeat(128)}}));
  const other=generateKeyPairSync("ed25519");
  await assert.rejects(f.consume({load:async()=>({...f.authority,publicKey:other.publicKey}),evidence:envelope(f.expected,other)}));
  const changed=structuredClone(f.expected);changed.activeContract.requirementsDigest=sha("different");
  changed.targetContract=structuredClone(changed.activeContract);
  await assert.rejects(f.consume({load:async()=>({...f.authority,expected:changed}),evidence:envelope(changed,f.keys)}));
  let reads=0;
  await assert.rejects(f.consume({load:async()=>++reads===1?f.authority:{...f.authority,
    policy:{...f.policy,protectionDigest:sha("rotated")}}}));
  assert.equal(readdirSync(f.root).some(n=>n.endsWith(".consumed.json")||n.endsWith(".claim.json")),false);
  await f.consume();
  for(const update of [{currentBase:"f".repeat(40)},{mergeTree:"f".repeat(40)},{reviewsSatisfied:false}]){
    await assert.rejects(f.revalidate({observe:observed({...state,...update})}));
  }
  await assert.rejects(f.revalidate({load:async()=>({...f.authority,policy:{...f.policy,mergerAppId:999}})}));
});
linuxTest("v2 refuses expired claims and clock rollback before and after observation",async t=>{
  let now=1_800_000_000_000;
  t.mock.method(Date,"now",()=>now);
  const f=await registeredHead(t,{ttl:1000});
  now-=1;await assert.rejects(f.consume(),/clock invalid/);
  now+=2;
  await assert.rejects(f.consume({observe:async()=>{now+=1000;return {observation:state,protectionDigest:f.policy.protectionDigest}}}),/expired/);
  assert.equal(readdirSync(f.root).some(n=>n.endsWith(".consumed.json")),false);
});
linuxTest("v2 rejects partial claim/consumed records and a legacy merge attempt in its ledger",async t=>{
  const f=await registeredHead(t);await f.consume();
  const claimFile=join(f.root,"github-123-"+head+".head-v2.claim.json");
  const original=readFileSync(claimFile,"utf8");
  writeFileSync(claimFile,"{","utf8");await assert.rejects(f.revalidate());
  writeFileSync(claimFile,original,"utf8");
  const consumption=join(f.root,"head-v2."+f.registration.requestId+".consumed.json");
  writeFileSync(consumption,"{}"+"\n","utf8");await assert.rejects(f.revalidate(),/consumption mismatch/);
  writeFileSync(join(f.root,"github-123.disposable-merge-attempt.json"),"{}",{mode:0o600});
  await assert.rejects(f.register({template:{...f.template,head:"9".repeat(40)}}),/v2 ledger/);
});
linuxTest("v2 repository lock and reservation reject concurrent consumers and survive process restart",async t=>{
  const f=await registeredHead(t);
  let release,entered;
  const paused=new Promise(resolve=>{release=resolve});
  const started=new Promise(resolve=>{entered=resolve});
  const running=f.consume({observe:async()=>{entered();await paused;return {observation:state,protectionDigest:f.policy.protectionDigest}}});
  await started;
  try{
    await assert.rejects(f.consume(),/EEXIST/);
    await assert.rejects(f.register({template:{...f.template,head:"9".repeat(40)}}),/EEXIST/);
  }finally{release();}
  await running;
  const moduleUrl=new URL("../../packages/mach-verify/src/wiring.ts",import.meta.url).href;
  const source='import {createPublicKey} from "node:crypto";import {readFileSync} from "node:fs";import {consumeHeadBoundAuthorization} from '+JSON.stringify(moduleUrl)+';const x=JSON.parse(readFileSync(0,"utf8"));try{await consumeHeadBoundAuthorization(x.root,x.target,x.signed,async()=>({expected:x.expected,policy:x.policy,publicKey:createPublicKey(x.key)}),async()=>x.observed);process.exitCode=1}catch(e){process.exitCode=e.code==="EEXIST"?23:2}';
  const input=JSON.stringify({root:f.root,target,signed:f.signed,expected:f.expected,policy:f.policy,
    key:f.keys.publicKey.export({type:"spki",format:"pem"}),observed:{observation:state,protectionDigest:f.policy.protectionDigest}});
  const result=await new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,["--input-type=module","-e",source],{stdio:["pipe","ignore","pipe"]});
    child.once("error",reject);child.once("close",resolve);child.stdin.end(input);
  });
  assert.equal(result,23);
});

linuxTest("v2 cannot reconstruct a lost consumption record from an existing claim",async t=>{
  const f=await registeredHead(t);await f.consume();
  const consumed="head-v2."+f.registration.requestId+".consumed.json";
  unlinkSync(join(f.root,consumed)); // adversarial disk-loss fixture, never production recovery
  await assert.rejects(f.consume(),/missing consumed record/);
  assert.equal(readdirSync(f.root).includes(consumed),false);
  await assert.rejects(f.revalidate());
});
linuxTest("v2 rejects clock rollback within a single observation even within registration lifetime",async t=>{
  let now=1_800_000_000_000;
  t.mock.method(Date,"now",()=>now);
  const f=await registeredHead(t);
  now+=100;
  await assert.rejects(f.consume({observe:async()=>{now-=50;return {observation:state,protectionDigest:f.policy.protectionDigest}}}),/clock invalid/);
  assert.equal(readdirSync(f.root).some(n=>n.endsWith(".consumed.json")),false);
});
