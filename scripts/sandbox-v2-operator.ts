import { execFileSync } from "node:child_process";
import { lstatSync, realpathSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { assertSeedInventory, parseV2PreparationArgs, seedReference, v2PreparationPlan, parseV2SetupArgs } from "./sandbox-v2-operator-config.ts";

function inspectSeed(directory:string){
  // A separate private bare copy of the public seed; not the spent v1
  // authority directory. Never fetch, checkout, write or read credentials.
  const s=lstatSync(directory);
  if(process.platform!=="linux"||!s.isDirectory()||s.isSymbolicLink()||
      s.uid!==process.getuid?.()||(s.mode&0o777)!==0o700||realpathSync(directory)!==path.resolve(directory))
    throw new Error("Expected canonical private Linux seed directory");
  const git=(args:string[])=>execFileSync("/usr/bin/git",[
    "--no-pager","--no-replace-objects","-c","core.fsmonitor=false","-c","protocol.allow=never",
    "--git-dir="+directory,...args],{
    env:{PATH:"/usr/bin:/bin",LC_ALL:"C",GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",
      GIT_TERMINAL_PROMPT:"0",GIT_NO_LAZY_FETCH:"1",GIT_OPTIONAL_LOCKS:"0"},
    timeout:10000,maxBuffer:2*1024*1024,stdio:["ignore","pipe","pipe"],
  }).toString("utf8").trim();
  if(git(["rev-parse","--is-bare-repository"])!=="true"||
      git(["rev-parse","--is-shallow-repository"])!=="false"||
      git(["rev-parse",seedReference.baseCommit+"^{tree}"])!==seedReference.baseTree)
    throw new Error("Seed tree or repository mismatch");
  const entries=git(["ls-tree","-r",seedReference.baseTree]).split("\n").map(line=>{
    const match=/^(100644) blob ([0-9a-f]{40})\t([A-Za-z0-9_./-]+)$/.exec(line);
    if(!match)throw new Error("Unsupported seed tree entry");
    return {mode:match[1],sha:match[2],path:match[3]};
  });
  assertSeedInventory(entries);
  return Object.freeze({case:"historical-seed-inspected",tree:seedReference.baseTree,blobCount:entries.length,
    providerWrites:false,liveStagesEnabled:false});
}
export function runSandboxV2Preparation(args:readonly string[]){
  const parsed=parseV2PreparationArgs(args);
  return parsed.mode==="plan"?v2PreparationPlan():inspectSeed(parsed.directory);
}
import {runV2SetupStage,privateFile} from "./sandbox-v2-setup.ts";
import {selectV2Candidate,v2CandidateStages,selectV2NegativeProbe} from "./sandbox-v2-operator-config.ts";
import {isGitHubBearer} from "./sandbox-operator-config.ts";

async function run(args:readonly string[]):Promise<unknown>{
  const mode=args[0];
  const candidate=v2CandidateStages.some(s=>s===mode);
  const negative=mode==="negative-probe";
  if(negative)selectV2NegativeProbe(args);
  if(candidate)selectV2Candidate(args); // Reject missing compiled approval before local IO.
  if(mode!=="credential-preflight"&&mode!=="bootstrap-check"&&mode!=="inspect-authority"&&!candidate&&!negative)return runSandboxV2Preparation(args);
  const directory=negative?selectV2NegativeProbe(args).directory:candidate?selectV2Candidate(args).directory:mode==="inspect-authority"?args[1]:parseV2SetupArgs(args).directory;
  if(typeof directory!=="string"||!directory.startsWith("/")||directory.includes("\0")||
     (mode==="inspect-authority"&&args.length!==2))throw new Error("Expected private absolute authority directory");
  if(process.platform!=="linux"||(process.getuid?.()??0)<=0)throw new Error("Trusted non-root Linux required");
  const checkout=path.resolve(fileURLToPath(new URL("../",import.meta.url)));
  const s=lstatSync(directory);
  if(!s.isDirectory()||s.isSymbolicLink()||s.uid!==process.getuid?.()||(s.mode&0o777)!==0o700||
    realpathSync(directory)!==path.resolve(directory)||directory===checkout||directory.startsWith(checkout+"/"))
    throw new Error("Expected private authority outside checkout");
  const git=(args:string[])=>execFileSync("/usr/bin/git",["--no-pager","--no-replace-objects","-c","core.fsmonitor=false","-C",checkout,...args],{
    env:{PATH:"/usr/bin:/bin",LC_ALL:"C",GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_OPTIONAL_LOCKS:"0"},
    timeout:10000,maxBuffer:2*1024*1024,stdio:["ignore","pipe","pipe"],
  }).toString("utf8").trim();
  const pin=(name:string)=>{
    const file=path.join(directory,name),stat=lstatSync(file);
    if(!stat.isFile()||stat.isSymbolicLink()||stat.uid!==process.getuid?.()||stat.nlink!==1||
      (stat.mode&0o777)!==0o600||stat.size>128)throw new Error("Invalid reviewed runner pin");
    return readFileSync(file,"utf8").trim();
  };
  const revision=git(["rev-parse","HEAD"]),tree=git(["rev-parse","HEAD^{tree}"]);
  if(git(["status","--porcelain","--untracked-files=all"])!==""||revision!==pin("verifier-revision")||tree!==pin("verifier-tree"))
    throw new Error("Reviewed clean runner revision/tree mismatch");
  if(negative){const {runV2NegativeProbe}=await import("./sandbox-v2-negative-probe.ts");return runV2NegativeProbe(args,revision,tree);}
  if(candidate){const {runV2CandidateStage}=await import("./sandbox-v2-candidate.ts");return runV2CandidateStage(args,revision,tree);}
  if(mode==="inspect-authority"){
    if(path.basename(directory)!=="mach-sandbox-v2-authority")throw new Error("Distinct v2 authority directory required");
    const reader=privateFile(directory,"reader.token").toString("utf8").trim();
    if(!isGitHubBearer(reader))throw new Error("Invalid reader credential");
    const {observeV2Authority}=await import("./sandbox-v2-authority.ts");
    return observeV2Authority(reader);
  }
  if(mode!=="credential-preflight"&&mode!=="bootstrap-check")throw new Error("Unsupported stage");
  return runV2SetupStage(mode,directory,revision,tree);
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  run(process.argv.slice(2)).then(result=>console.log(JSON.stringify(result))).catch(()=>{
    // Never echo arbitrary provider, key parser or filesystem diagnostics.
    console.error("V2 setup stopped; preserve audit and reconcile. Candidate live stages remain disabled.");
    process.exitCode=1;
  });
}
