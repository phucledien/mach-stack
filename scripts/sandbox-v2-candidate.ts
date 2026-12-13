// Staged composition for the exact disposable sandbox only. No arbitrary
// target, runtime stage override, v1 fallback, or provider merge bypass.
import {createHash,createPrivateKey,createPublicKey} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readdirSync} from "node:fs";
import path from "node:path";
import {requiredVerificationPlan} from "@mach-stack/create-mach/node";
import {canonicalEvidenceJson,issueTrustedEvidence,verifyTrustedEvidence,registerHeadBoundRequest,
  publishGitHubHeadBoundCheck,revokeGitHubHeadBoundCheck,inspectGitHubHeadBoundPublication,mergeGitHubHeadBoundCandidate} from "@mach-stack/verify/node";
import {api,arr,obj,privateDir,privateFile,durable,requireThat,withApp} from "./sandbox-v2-setup.ts";
import {observeV2Authority,sha256} from "./sandbox-v2-authority.ts";
import {observedPositiveSeed as target,seedReference,seedBlobs,bootstrapFixture,selectV2Candidate,setupApps} from "./sandbox-v2-operator-config.ts";
import type {V2CandidatePin} from "./sandbox-v2-operator-config.ts";
import {isGitHubBearer} from "./sandbox-operator-config.ts";
import {observeWorkerDenials,assertWorkerDenialProof,assertV2StageReceipt,assertV2LocalStageReceipt,
  v2VerificationApprovalBinding,v2PublicationApprovalBinding,v2RevocationApprovalBinding} from "./sandbox-v2-probes.ts";

const root="/repos/"+target.repository;
const gitExecutable="/usr/bin/git",dockerExecutable="/usr/bin/docker";
const oid=(s:unknown):s is string=>typeof s==="string"&&/^[0-9a-f]{40}$/.test(s)&&/[1-9a-f]/.test(s);
const digest=(v:unknown)=>sha256(canonicalEvidenceJson(v));
const protectedInputs=[".github","specs","internal/app","internal/infrastructure","cmd",
  ".gitignore","README.md","go.mod","go.sum","go.work","go.work.sum","mach.architect.json","mach.gates.json"] as const;
function mergeTarget(pin:V2CandidatePin){
  return {repository:target.repository,repositoryId:target.repositoryId,pullNumber:pin.pullNumber,baseRef:"main"};
}
function assertPin(pin:V2CandidatePin,revision:string,tree:string):void{
  requireThat(Number.isSafeInteger(pin.pullNumber)&&pin.pullNumber>0&&Number.isSafeInteger(pin.authorId)&&pin.authorId>0&&
    Number.isSafeInteger(pin.reviewerId)&&pin.reviewerId>0&&pin.reviewerId!==pin.authorId&&oid(pin.head)&&
    pin.head!==target.baseCommit&&pin.head!==bootstrapFixture.head&&pin.tree===(pin.caseId==="negative-control"?seedReference.negativeTree:seedReference.positiveTree)&&
    /^sha256:[0-9a-f]{64}$/.test(pin.image)&&/^[0-9a-f]{64}$/.test(pin.keyId)&&
    oid(revision)&&oid(tree)&&
    Number.isSafeInteger(pin.ttlMs)&&pin.ttlMs>0&&pin.ttlMs<=3600000,"Incomplete or unreviewed candidate authority pin");
}
export function assertCandidateTreeEntries(input:unknown,negative:boolean):void{
  const entries=arr(input).map(obj);
  const expected={...seedBlobs,[seedReference.candidateFile]:negative?seedReference.negativeQuoteBlob:seedReference.positiveQuoteBlob};
  requireThat(entries.length===Object.keys(expected).length&&new Set(entries.map(e=>e.path)).size===entries.length&&
    entries.every(e=>Object.keys(e).length===3&&typeof e.path==="string"&&Object.hasOwn(expected,e.path)&&e.mode==="100644"&&
      e.sha===expected[e.path as keyof typeof expected]),"Candidate blob/mode inventory differs");
}
function gitRepo(repository:string,args:string[]):Buffer{
  return execFileSync(gitExecutable,["--no-pager","--no-replace-objects","-c","core.fsmonitor=false","-c","protocol.allow=never",
    "--git-dir="+repository,...args],{env:{PATH:"/usr/bin:/bin",LC_ALL:"C",GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",
      GIT_TERMINAL_PROMPT:"0",GIT_NO_LAZY_FETCH:"1",GIT_OPTIONAL_LOCKS:"0"},
    timeout:10000,maxBuffer:2*1024*1024,stdio:["ignore","pipe","pipe"]});
}
function contractFor(repository:string,pin:V2CandidatePin){
  const g=(...args:string[])=>gitRepo(repository,args).toString("utf8").trim();
  requireThat(g("rev-parse","--is-bare-repository")==="true"&&g("rev-parse","--is-shallow-repository")==="false"&&
    g("rev-parse",target.baseCommit+"^{tree}")===target.baseTree&&g("rev-parse",pin.head+"^{tree}")===pin.tree&&
    g("rev-list","--parents","-n","1",pin.head)===pin.head+" "+target.baseCommit,
    "Exact fresh candidate object identity required");
  const entries=g("ls-tree","-r",pin.tree).split("\n").map(line=>{
    const m=/^(100644) blob ([0-9a-f]{40})\t([A-Za-z0-9_./-]+)$/.exec(line);
    requireThat(m,"Unsupported candidate tree entry");
    return {mode:m[1],sha:m[2],path:m[3]};
  });
  assertCandidateTreeEntries(entries,pin.caseId==="negative-control");
  const hashes:Record<string,string>={};
  for(const [file,blob] of Object.entries(seedBlobs)){
    requireThat(g("rev-parse",target.baseCommit+":"+file)===blob,"Baseline blob identity changed");
    const bytes=gitRepo(repository,["cat-file","blob",blob]);
    requireThat(createHashForBlob(bytes)===blob,"Baseline blob content differs");
    hashes[file]=sha256(bytes);
  }
  const requiredManifest=requiredVerificationPlan({language:"go",preset:"backend"}).manifest;
  const expectedGates=[{id:"go-build",argv:["go","build","-buildvcs=false","./..."],cwd:".",timeoutMs:120000},
    {id:"go-test",argv:["go","test","-buildvcs=false","./..."],cwd:".",timeoutMs:120000}];
  requireThat(requiredManifest.version===1&&digest(requiredManifest.gates)===digest(expectedGates),"Independent required Go plan changed");
  const trees=new Set([".github","specs","internal/app","internal/infrastructure","cmd"]);
  return {version:1,project:target.repository,ownershipPolicy:{version:1,project:target.repository,revision:target.baseCommit,
    rules:protectedInputs.map(file=>({path:file,kind:trees.has(file)?"tree":"file",owner:"fomodoro/mach-authority"}))},
    policyDigest:hashes["mach.architect.json"],requirementsDigest:hashes["specs/quote.md"],
    acceptanceDigest:sha256(JSON.stringify({test:hashes["internal/app/http_test.go"],module:hashes["go.mod"],
      workflow:hashes[".github/workflows/verify.yml"],gates:hashes["mach.gates.json"]})),
    capabilitiesDigest:sha256("[]"),requiredManifest,image:pin.image,profile:"go-backend-v1"};
}
function createHashForBlob(bytes:Buffer):string{return createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");}
async function candidateObservation(reader:string,checksToken:string,pin:V2CandidatePin,unused:boolean){
  const authority=await observeV2Authority(reader,pin.reviewerId);
  const ppath=root+"/pulls/"+pin.pullNumber;
  function pull(raw:unknown):string{
    const p=obj(raw),base=obj(p.base),head=obj(p.head),user=obj(p.user);
    requireThat(p.number===pin.pullNumber&&p.state==="open"&&p.draft===false&&p.merged===false&&p.mergeable===true&&
      user.id===pin.authorId&&base.ref==="main"&&base.sha===target.baseCommit&&head.sha===pin.head&&
      obj(base.repo).id===target.repositoryId&&obj(head.repo).id===target.repositoryId&&oid(p.merge_commit_sha)&&
      p.merge_commit_sha!==pin.head&&p.merge_commit_sha!==target.baseCommit&&p.merge_commit_sha!==bootstrapFixture.head,"Candidate moved or is not exact reviewed PR");
    return p.merge_commit_sha;
  }
  const merge=pull(await api(reader,ppath));
  for(const [sha,parents] of [[pin.head,[target.baseCommit]],[merge,[target.baseCommit,pin.head]]] as const){
    const c=obj(await api(reader,root+"/git/commits/"+sha));
    requireThat(c.sha===sha&&obj(c.tree).sha===pin.tree&&digest(arr(c.parents).map(x=>obj(x).sha))===digest(parents),
      "Candidate or synthetic parent/tree mismatch");
  }
  async function review(){
    if(pin.caseId==="negative-control")return;
    const list=arr(await api(reader,ppath+"/reviews?per_page=100")).map(obj);
    const latest=list.filter(v=>obj(v.user).id===pin.reviewerId&&v.state!=="COMMENTED").at(-1);
    requireThat(latest&&obj(latest.user).type==="User"&&latest.state==="APPROVED"&&latest.commit_id===pin.head,
      "Missing independent exact HEAD review");
  }
  await review();
  const ordinary:Record<string,unknown>[]=[];
  for(const sha of [pin.head,merge]){
    const path=root+"/commits/"+sha;
    const inv=obj(await api(checksToken,path+"/check-runs?filter=all&per_page=100"));
    const list=arr(inv.check_runs).map(obj);
    requireThat(inv.total_count===list.length&&new Set(list.map(c=>c.id)).size===list.length&&list.every(c=>c.head_sha===sha),
      "Incomplete candidate check inventory");
    requireThat(!list.some(c=>c.name==="mach/trusted-evidence-v1"||
      (c.name==="mach/trusted-evidence-head-v2"&&(unused||sha!==pin.head))),"Conflicting trusted check");
    requireThat(!arr(await api(reader,path+"/statuses?per_page=100")).map(obj).some(s=>
      ["verify","mach/trusted-evidence-v1","mach/trusted-evidence-head-v2"].includes(String(s.context))),"Conflicting required status");
    ordinary.push(...list.filter(c=>c.name==="verify"));
  }
  requireThat(ordinary.length>0&&ordinary.every(c=>obj(c.app).id===15368&&c.status==="completed"&&
    c.conclusion===(pin.caseId==="negative-control"?"failure":"success")),"Ordinary CI control not established");
  requireThat(pull(await api(reader,ppath))===merge,"Synthetic revision moved during observation");
  await review();
  await observeV2Authority(reader,pin.reviewerId);
  return {policy:authority.policy,merge};
}
export async function runV2CandidateStage(args:readonly string[],revision:string,tree:string):Promise<unknown>{
  // Reject before credentials, local state, or network, even with plausible args.
  const {stage,pin,directory}=selectV2Candidate(args);
  assertPin(pin,revision,tree);
  requireThat(process.platform==="linux"&&(process.getuid?.()??0)>0&&path.basename(directory)==="mach-sandbox-v2-authority","Trusted v2 host required");
  privateDir(directory);
  const audit=privateDir(path.join(directory,"audit")),ledger=privateDir(path.join(directory,"ledger"));
  const reader=privateFile(directory,"reader.token").toString("utf8").trim();
  requireThat(isGitHubBearer(reader),"Invalid reader token");
  const prefix="candidate-"+pin.head+"-";
  const read=(name:string):unknown=>JSON.parse(privateFile(audit,prefix+name+".json").toString("utf8")) as unknown;
  const save=(name:string,data:unknown)=>durable(audit,prefix+name+".json",data);
  const selected=mergeTarget(pin);
  const readLedger=(name:string):unknown=>JSON.parse(privateFile(ledger,name).toString("utf8")) as unknown;
  const localApproval=(approvalStage:"verify"|"publish"|"revoke",binding:unknown)=>
    assertV2LocalStageReceipt(read(approvalStage+"-approval"),approvalStage,binding,revision,tree);
  // Cleanup does not depend on a current key, fresh request or unchanged
  // protection. The existing core matches the durable claim and check.
  if(stage==="revoke"){
    requireThat(pin.caseId==="positive","Only reviewed publication candidate may be revoked");
    const intentName="github-"+target.repositoryId+"-"+pin.head+".head-v2.publication.json";
    const intent=readLedger(intentName);
    const binding=v2RevocationApprovalBinding(pin,intent);
    const approve=()=>{
      requireThat(digest(readLedger(intentName))===digest(intent),"Revocation intent changed");
      localApproval("revoke",binding);
    };
    approve(); // Before marker or token mint; no expiry or signing-key dependency.
    save("revoke-attempt",{stage,selected,head:pin.head});
    const result=await withApp(directory,"verifier",checksToken=>{
      approve();
      return revokeGitHubHeadBoundCheck(ledger,selected,pin.head,{readToken:reader,checksToken});
    });
    save("revoked",result);return result;
  }
  const repository=privateDir(path.join(directory,"objects.git")),workspaceParent=privateDir(path.join(directory,"stage"));
  const infrastructure={repository,workspaceParent,gitExecutable,dockerExecutable};
  const makeTemplate=()=>{
    requireThat(privateFile(directory,"image-id").toString("utf8").trim()===pin.image,"Image pin differs");
    const contract=contractFor(repository,pin);
    return {version:1,project:target.repository,base:target.baseCommit,head:pin.head,tree:pin.tree,
      verifierRevision:revision,activeContract:contract,targetContract:structuredClone(contract),transitionIdentity:null,approvals:[]};
  };
  const keys=()=>{
    const privateKey=createPrivateKey(privateFile(directory,"evidence.pem"));
    requireThat(privateKey.asymmetricKeyType==="ed25519","Separate Ed25519 evidence key required");
    const publicKey=createPublicKey(privateKey);
    requireThat(sha256(publicKey.export({type:"spki",format:"der"}))===pin.keyId,"Evidence key pin differs");
    return {privateKey,publicKey};
  };
  const template=makeTemplate();const {privateKey,publicKey}=keys();
  // No token persists into isolated verification. Observe with a temporary
  // verifier credential, revoke before invoking any candidate gate.
  if(stage==="preflight"||stage==="verify"){
    const approve=()=>{
      if(stage==="verify"&&pin.caseId==="positive")localApproval("verify",v2VerificationApprovalBinding(pin));
    };
    approve();
    const observation=await withApp(directory,"verifier",checksToken=>candidateObservation(reader,checksToken,pin,true));
    if(stage==="preflight")return {case:pin.caseId,stage,head:pin.head,tree:pin.tree,merge:observation.merge,providerWrites:false};
    approve(); // After observation/cleanup, before permanently reserving HEAD.
    requireThat(!readdirSync(audit).includes(prefix+"verify-attempt.json"),"Verification already attempted");
    save("verify-attempt",{selected,head:pin.head,revision,tree});
    const {registration,expected}=await registerHeadBoundRequest(ledger,selected,template,observation.policy,publicKey,pin.ttlMs);
    save("expected",{expected,registration,runnerRevision:revision,runnerTree:tree});
    const result=issueTrustedEvidence(expected,infrastructure,privateKey);
    if(pin.caseId==="negative-control"){
      requireThat(result.status==="not-issued"&&result.observation.status!=="denied"&&
        result.observation.report.status==="failed"&&
        digest(result.observation.report.gates.map(g=>[g.id,g.status]))===digest([["go-build","passed"],["go-test","failed"]]),
        "Negative regression did not fail as expected");
      const proof={case:pin.caseId,head:pin.head,tree:pin.tree,evidenceIssued:false,providerWrites:false};
      save("negative-proof",proof);return proof;
    }
    requireThat(result.status==="issued","Required isolated verification did not issue evidence");
    verifyTrustedEvidence(expected,result.evidence,publicKey);
    save("evidence",result.evidence);
    return {case:pin.caseId,head:pin.head,tree:pin.tree,requestId:registration.requestId,evidenceIssued:true,providerWrites:false};
  }
  requireThat(pin.caseId==="positive"&&(stage==="publish"||stage==="worker-probe"||stage==="merge"),"Controls cannot publish, probe or merge");
  const stored=obj(read("expected")),registered=obj(stored.registration);
  requireThat(stored.runnerRevision===revision&&stored.runnerTree===tree&&typeof registered.requestId==="string"&&/^[0-9a-f]{64}$/.test(registered.requestId),"Invalid registered challenge or changed runner pins");
  const requestId=registered.requestId;
  const evidence=read("evidence");
  const approvePublication=()=>{
    if(stage!=="publish")return;
    requireThat(digest(read("expected"))===digest(stored)&&digest(read("evidence"))===digest(evidence)&&
      digest(readLedger("head-v2."+requestId+".registered.json"))===digest(registered),
      "Stored publication registration or evidence changed");
    localApproval("publish",v2PublicationApprovalBinding(pin,registered,stored.expected,evidence,revision,Date.now()));
  };
  approvePublication(); // Before any publication-related provider read, marker or mint.
  const load=async()=>{
    const expected={...makeTemplate(),requestId};
    requireThat(digest(expected)===digest(stored.expected),"Independent expected context changed");
    const currentKey=keys().publicKey;
    const payload=verifyTrustedEvidence(expected,evidence,currentKey);
    approvePublication();
    const {policy}=await observeV2Authority(reader,pin.reviewerId);
    if(stage==="publish"){
      requireThat(digest(payload)===registered.evidenceDigest&&digest(policy)===registered.policyDigest,
        "Publication signed payload or current policy differs from registration");
      approvePublication();
    }
    return {expected,publicKey:currentKey,policy};
  };
  await load();
  if(stage==="worker-probe"){
    const receipt=read("worker-probe-approval");
    save("worker-probe-attempt",{selected,head:pin.head,requestId,revision,tree});
    const settled=await withApp(directory,"verifier",async checksToken=>{
      const refresh=async()=>{
        await candidateObservation(reader,checksToken,pin,false);
        return inspectGitHubHeadBoundPublication(ledger,selected,{readToken:reader,checksToken},evidence,load);
      };
      const initial=await refresh();
      assertV2StageReceipt(receipt,stage,initial,revision,tree,null);
      return withApp(directory,"worker",workerToken=>{
        requireThat(new Set([reader,checksToken,workerToken]).size===3,"Independent worker credential required");
        return observeWorkerDenials(workerToken,initial,async()=>{
          const current=await refresh();
          assertV2StageReceipt(read("worker-probe-approval"),stage,current,revision,tree,null);
          return current;
        },operation=>save(operation+"-attempt",{selected,head:pin.head,requestId}));
      });
    });
    const proof={version:2,case:"worker-denials-observed",workerAppId:setupApps.worker.appId,
      workerInstallationId:setupApps.worker.installationId,...settled,workerTokenRevoked:true,verifierTokenRevoked:true};
    assertWorkerDenialProof(proof,settled.binding);
    save("worker-denials",proof);return proof;
  }
  if(stage==="merge"){
    // Require both a compiled stage pin and separate exact-context owner
    // review recorded by the independent operator. Core alone sends
    // the authorized merge PUT; no fallback raw write.
    const proof=read("worker-denials"),receipt=read("merge-approval");
    save("merge-stage-attempt",{selected,head:pin.head,requestId,revision,tree});
    const result=await withApp(directory,"verifier",async checksToken=>{
      const refresh=async()=>{
        await candidateObservation(reader,checksToken,pin,false);
        const current=await inspectGitHubHeadBoundPublication(ledger,selected,{readToken:reader,checksToken},evidence,load);
        assertWorkerDenialProof(proof,current);
        assertV2StageReceipt(receipt,stage,current,revision,tree,proof);
        assertV2StageReceipt(read("merge-approval"),stage,current,revision,tree,read("worker-denials"));
        return current;
      };
      await refresh(); // never mint merger before exact denial proof
      return withApp(directory,"merger",async mergeToken=>{
        const current=await refresh();
        return mergeGitHubHeadBoundCandidate(ledger,selected,"disposable-head-v2",{readToken:reader,checksToken,mergeToken},evidence,async()=>{
          assertV2StageReceipt(read("merge-approval"),stage,current,revision,tree,read("worker-denials"));
          return load();
        });
      });
    });
    const observed={...result,verifierTokenRevoked:true,mergerTokenRevoked:true};
    save("merged",observed);return observed;
  }
  requireThat(stage==="publish","Unexpected candidate stage");
  approvePublication();
  save("publish-attempt",{selected,head:pin.head,requestId});
  const result=await withApp(directory,"verifier",async checksToken=>{
    await candidateObservation(reader,checksToken,pin,true);
    approvePublication();
    // Core invokes load during its locked authority refreshes, so the exact
    // private receipt is checked again at each publication phase.
    return publishGitHubHeadBoundCheck(ledger,selected,{readToken:reader,checksToken},evidence,load);
  });
  save("published",result);
  return result;
}
