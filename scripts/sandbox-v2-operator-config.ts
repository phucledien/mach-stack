// P4d2c.5b1: offline provisioning/review only. This is not live authority.
// These historical trees are a public source seed, not a v2 target pin.
export const seedReference=Object.freeze({
  repository:"fomodoro/mach-sandbox",repositoryId:1492922059,
  baseCommit:"68792e0b69b3e4888ee81b021058172b74cb4a2f",
  baseTree:"754d05b32882e86637fa3d406d408f74c3d73604",
  positiveTree:"dd5bf08867f65b366f9457bfcf329aa113ff74fd",
  negativeTree:"a65d84a455f2c91dd53529ebc8d94efc1195085d",
  candidateFile:"internal/domain/quote.go",
  baseQuoteBlob:"a7fd6d7a012c3a99c9173704edb7622e0529a925",
  positiveQuoteBlob:"6840b514da773a14758154d31c62fe034eb36c19",
  negativeQuoteBlob:"5fe425c6162bc1a74c1a3cd330da89ac9e430fc7",
});
export const seedBlobs=Object.freeze({
  ".github/workflows/verify.yml":"871fad588a40d2055ef3a448b728c8e714ac49d9",
  ".gitignore":"9c3d3d14f936f952846085c0aa9247e7ee465456",
  "README.md":"72a5a44a715d482e6c82ec5fb9dd36f48faad877",
  "cmd/server/main.go":"a327a70921e6b10d120f19dc28712f883befe8ec",
  "go.mod":"b07b246e6120c746184363d21ae33e6870b97f02",
  "internal/app/http.go":"5d91771f5da4b4111d5bad056a9daa12fb93b66e",
  "internal/app/http_test.go":"f141b5577394e1bb7e6b7c541c8c903490dbd392",
  "internal/domain/quote.go":seedReference.baseQuoteBlob,
  "internal/infrastructure/catalog.go":"8ffa4931335f4c7f09e9cb63953f689d1f754d82",
  "mach.architect.json":"cab19a2df5a2afe7699b21a45e41fa0a23fc3432",
  "mach.gates.json":"1d0bf5833f0928ed6c8161d362993ee4c1403ed8",
  "specs/quote.md":"4194a6226c1ed4ed9b9fa518edf85ab9f077e6d5",
});
// Independently observed seed only, NOT an approved live target.
export const observedPositiveSeed=Object.freeze({
  repository:"fomodoro/mach-sandbox-v2-positive",repositoryId:1493816260,baseRef:"main",
  initialCommit:"5e912f2c9cb3212ac6602077871ee0a0c125fc45",
  baseCommit:"b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5",baseTree:seedReference.baseTree,
  protectedAtObservation:false,
});
// Explicit proposals only, not a live allowlist.
export const proposedCases=Object.freeze([
  "positive","missing-check","source-spoof","replay","stale-authority","fault",
] as const);
export const plannedStages=Object.freeze([
  "preflight","verify","publish","revoke","probe","merge",
] as const);
export type PlannedStage=typeof plannedStages[number];
export type PrepArgs=Readonly<{mode:"plan"}>|Readonly<{mode:"inspect-seed";directory:string}>;
export function parseV2PreparationArgs(args:readonly string[]):PrepArgs {
  if(args.length===1&&args[0]==="plan")return Object.freeze({mode:"plan"});
  if(args.length===2&&args[0]==="inspect-seed"&&typeof args[1]==="string"&&args[1].startsWith("/")&&!args[1].includes("\0"))
    return Object.freeze({mode:"inspect-seed",directory:args[1]});
  // Deliberately no production or live stage dispatch, even if a caller
  // supplies an otherwise plausible case name, token or path.
  throw new Error("V2 preparation only: plan | inspect-seed /absolute/private/seed.git; live stages are disabled");
}
export function v2PreparationPlan(){
  return Object.freeze({
    version:2,protocol:"head-bound-v2",status:"staged-disposable-candidate",
    approvedTargetCount:approvedV2Candidates.length,liveStagesEnabled:true,
    productionActivation:false,publicationEnabled:false,mergeEnabled:false,
    // Capability inventory only: no provider mutation is authorized by plan.
    approvedControlStages:approvedV2Candidates.filter(pin=>pin.caseId!=="positive").map(pin=>({caseId:pin.caseId,stages:pin.stages})),
    compiledPositiveStages:approvedV2Candidates.find(pin=>pin.caseId==="positive")?.stages??[],
    requiresSeparateStageReceipts:true,
    proposedRepositories:Object.freeze(proposedCases.map(id=>({caseId:id,proposedName:"fomodoro/mach-sandbox-v2-"+id}))),
    plannedStages,seed:seedReference,observedPositiveSeed,
    missing:Object.freeze([
      "reviewed remaining case allocation","independent owner/worker/reviewer IDs and permissions",
      "fresh local publication candidate objects and preserved ledger","independent execution-stage receipts",
      "live reobservation of reviewed protection digest","reviewed deployed verifier revision/tree",
      "reviewed worker-denial and negative case pins, exact merge-stage approval",
    ]),
  });
}
// Review helper for the exact baseline blob inventory, no provider access.
export function assertSeedInventory(input:unknown):void{
  if(!Array.isArray(input)||input.length!==Object.keys(seedBlobs).length)throw new Error("Seed inventory differs");
  const seen=new Set<string>();
  for(const entry of input as unknown[]){
    if(entry===null||typeof entry!=="object"||Array.isArray(entry))throw new Error("Invalid seed entry");
    const v=entry as Record<string,unknown>;
    if(Object.keys(v).length!==3||typeof v.path!=="string"||!Object.hasOwn(seedBlobs,v.path)||
      v.mode!=="100644"||v.sha!==seedBlobs[v.path as keyof typeof seedBlobs]||seen.has(v.path))
      throw new Error("Seed blob/mode differs");
    seen.add(v.path);
  }
}


// Reviewed setup-only target. This does not authorize candidate verification,
// success publication, protection updates or a merge.
export const setupApps=Object.freeze({
  verifier:Object.freeze({appId:6170607,installationId:191740991,permissions:Object.freeze({checks:"write",metadata:"read"})}),
  merger:Object.freeze({appId:6170959,installationId:191749604,permissions:Object.freeze({contents:"write",pull_requests:"read",metadata:"read"})}),
  worker:Object.freeze({appId:6191018,installationId:192262859,permissions:Object.freeze({contents:"write",pull_requests:"write",metadata:"read"})}),
});
export type SetupRole=keyof typeof setupApps;
export const bootstrapFixture=Object.freeze({
  branch:"mach-v2-bootstrap",head:"f5ec3d72cda1814c6578ff6b4c2b599d71be9f1d",
  tree:seedReference.baseTree,parent:observedPositiveSeed.baseCommit,
  name:"mach/trusted-evidence-head-v2",
  externalId:"mach:bootstrap:v2:f5ec3d72cda1814c6578ff6b4c2b599d71be9f1d",
});
export function parseV2SetupArgs(args:readonly string[]):Readonly<{mode:"credential-preflight"|"bootstrap-check";directory:string}>{
  if(args.length!==2||(args[0]!=="credential-preflight"&&args[0]!=="bootstrap-check")||
     typeof args[1]!=="string"||!args[1].startsWith("/")||args[1].includes("\0"))
    throw new Error("Expected explicit v2 setup stage and private absolute authority directory");
  return {mode:args[0],directory:args[1]};
}


// Observed configuration, not authority activation. Full digest deliberately
// pinned; any provider metadata churn requires a separate configuration review.
export const observedV2ProtectionDigest="21017494bb15ab951fa1249ce8d69c187c06fcce7d911b02a0e94dc41b3a8ded";
export const v2CandidateStages=Object.freeze(["preflight","verify","publish","revoke","worker-probe","merge"] as const);
export type V2CandidateStage=typeof v2CandidateStages[number];
export type V2CandidatePin=Readonly<{
  caseId:"positive"|"positive-control"|"negative-control";
  pullNumber:number;authorId:number;reviewerId:number;
  head:string;tree:string;image:string;keyId:string;
  ttlMs:number;
  stages:readonly V2CandidateStage[];
}>;
// Exact disposable capabilities only (VERIFY-016d), not dispatch consent.
// The spent controls stay verification-only; positive mutations and fresh
// verification require separate private receipts. No production target.
const controlStages=Object.freeze(["preflight","verify"] as const);
const positiveStages=Object.freeze(["preflight","verify","publish","worker-probe","merge","revoke"] as const);
export const approvedV2Candidates:readonly V2CandidatePin[]=Object.freeze([
  Object.freeze({caseId:"positive-control",pullNumber:1,authorId:14150687,reviewerId:46081290,
    head:"716e9a10abcabeed7a03c3441fd9bbdd18922916",tree:seedReference.positiveTree,
    image:"sha256:686e765c6ec1020f946ba08ab7892890b832ba7109c6f957d461266976d62128",
    keyId:"2af5b6bc49fc0cab00bdec6d86efb17ee6aa64cad84236e558cd27c482c3952c",ttlMs:1800000,stages:controlStages} as const),
  Object.freeze({caseId:"negative-control",pullNumber:2,authorId:14150687,reviewerId:46081290,
    head:"58b2a275733f14e7c5d0d5f642ceba5f34249ff7",tree:seedReference.negativeTree,
    image:"sha256:686e765c6ec1020f946ba08ab7892890b832ba7109c6f957d461266976d62128",
    keyId:"2af5b6bc49fc0cab00bdec6d86efb17ee6aa64cad84236e558cd27c482c3952c",ttlMs:1800000,stages:controlStages} as const),
  Object.freeze({caseId:"positive",pullNumber:3,authorId:14150687,reviewerId:46081290,
    head:"991b3e4775b9c8bb3398f1738316404b1da118e5",tree:seedReference.positiveTree,
    image:"sha256:686e765c6ec1020f946ba08ab7892890b832ba7109c6f957d461266976d62128",
    keyId:"2af5b6bc49fc0cab00bdec6d86efb17ee6aa64cad84236e558cd27c482c3952c",ttlMs:3600000,stages:positiveStages} as const),
]);
export function selectV2Candidate(args:readonly string[]):Readonly<{stage:V2CandidateStage;pin:V2CandidatePin;directory:string}>{
  const [stage,caseId,directory]=args;
  if(args.length!==3||!v2CandidateStages.includes(stage as V2CandidateStage)||
     typeof directory!=="string"||!directory.startsWith("/")||directory.includes("\0"))
    throw new Error("Expected explicit v2 candidate stage, reviewed case and private authority directory");
  const pin=approvedV2Candidates.find(p=>p.caseId===caseId);
  if(!pin||!pin.stages.includes(stage as V2CandidateStage))
    throw new Error("Candidate stage disabled: no reviewed live target or approval");
  return {stage:stage as V2CandidateStage,pin,directory};
}


// Dedicated negative repositories are deliberately unallocated. No live
// probe target can be supplied by CLI, environment, candidate or local JSON.
export type V2NegativeProbePin=Readonly<{
  caseId:"missing-check"|"source-spoof";
  repository:string;repositoryId:number;base:string;head:string;tree:string;
  pullNumber:number;authorId:number;reviewerId:number;protectionDigest:string;
  knownSynthetic:readonly string[];
  // Source-spoof uses a previously separately approved observed wrong-source
  // check, not a manufactured verifier success. Null for missing-check.
  spoof:Readonly<{checkId:number;appId:number;head:string}>|null;
}>;
export const approvedV2NegativeProbes:readonly V2NegativeProbePin[]=Object.freeze([]);
export function selectV2NegativeProbe(args:readonly string[]){
  const [mode,caseId,directory]=args;
  if(args.length!==3||mode!=="negative-probe"||typeof directory!=="string"||
    !directory.startsWith("/")||directory.includes("\0"))throw new Error("Expected explicit negative case and authority directory");
  const pin=approvedV2NegativeProbes.find(p=>p.caseId===caseId);
  if(!pin)throw new Error("Negative probe disabled: no reviewed dedicated target or approval");
  return {pin,directory};
}
