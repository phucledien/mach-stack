import { execFileSync } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { assertSeedInventory, parseV2PreparationArgs, seedReference, v2PreparationPlan } from "./sandbox-v2-operator-config.ts";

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
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  try{console.log(JSON.stringify(runSandboxV2Preparation(process.argv.slice(2))));}
  catch{
    // Do not echo filesystem paths, untrusted Git data or environment.
    console.error("V2 preparation stopped; inspect local inputs and reviewed seed. Live stages remain disabled.");
    process.exitCode=1;
  }
}
