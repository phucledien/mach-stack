// Independently reviewed identities for ONE disposable experiment.
// Do not generalize to production or derive these from candidate files.
export const sandbox = Object.freeze({
  repository: "fomodoro/mach-sandbox", repositoryId: 1492922059, baseRef: "main",
  base: "68792e0b69b3e4888ee81b021058172b74cb4a2f",
  baseTree: "754d05b32882e86637fa3d406d408f74c3d73604",
  reviewerId: 46081290, authorId: 14150687,
  verifier: { appId: 6170607, installationId: 191740991, permissions: { checks: "write", metadata: "read" } },
  merger: { appId: 6170959, installationId: 191749604, permissions: { contents: "write", pull_requests: "read", metadata: "read" } },
  positive: { pullNumber: 1, head: "d684619b9c7379fb71fb0560d6d61c29330f0372",
    tree: "dd5bf08867f65b366f9457bfcf329aa113ff74fd", merge: "c25cab12f098d33c236f45be27c1b2a08b9d0dae" },
  negative: { pullNumber: 2, head: "d68c2666d787327ce842b92f4108e3038cf9cbb9",
    tree: "a65d84a455f2c91dd53529ebc8d94efc1195085d", merge: "5a5e1a00ba6345ceffd7f5188870433387c3c70e" },
});
export type SandboxCandidate = typeof sandbox.positive | typeof sandbox.negative;
export const checkPolicy = { appId: sandbox.verifier.appId, reviewerIds: [sandbox.reviewerId], minimumReviews: 1 };
export const mergePolicy = { version: 1, mode: "disposable-one-shot", mergerAppId: sandbox.merger.appId,
  requiredChecks: [{ context: "verify", appId: 15368 }, { context: "mach/trusted-evidence-v1", appId: sandbox.verifier.appId }] };
export const protectedInputs = [
  ".github", "specs", "internal/app", "internal/infrastructure", "cmd",
  ".gitignore", "README.md", "go.mod", "go.sum", "go.work", "go.work.sum",
  "mach.architect.json", "mach.gates.json",
] as const;
export const approvedBlobs = Object.freeze({
  "mach.architect.json": "cab19a2df5a2afe7699b21a45e41fa0a23fc3432",
  "mach.gates.json": "1d0bf5833f0928ed6c8161d362993ee4c1403ed8",
  "specs/quote.md": "4194a6226c1ed4ed9b9fa518edf85ab9f077e6d5",
  "internal/app/http_test.go": "f141b5577394e1bb7e6b7c541c8c903490dbd392",
  "go.mod": "b07b246e6120c746184363d21ae33e6870b97f02",
  ".github/workflows/verify.yml": "871fad588a40d2055ef3a448b728c8e714ac49d9",
});
export function sandboxTarget(candidate: SandboxCandidate) {
  return { repository: sandbox.repository, repositoryId: sandbox.repositoryId,
    pullNumber: candidate.pullNumber, baseRef: sandbox.baseRef };
}
export function assertSandboxArgs(args: readonly string[]): { mode: "verify" | "exercise" | "resume" | "reconcile-stale"; directory: string } {
  if (args.length !== 2 || (args[0] !== "verify" && args[0] !== "exercise" && args[0] !== "resume" && args[0] !== "reconcile-stale") ||
      typeof args[1] !== "string" || !args[1].startsWith("/") || args[1].includes("\0")) {
    throw new Error("Usage: node scripts/sandbox-operator.ts verify|exercise|resume|reconcile-stale /absolute/private/authority");
  }
  return { mode: args[0], directory: args[1] };
}
export function exactPermissions(input: unknown, expected: Record<string, string>): boolean {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return false;
  const p = input as Record<string, unknown>;
  return Object.keys(p).length === Object.keys(expected).length &&
    Object.entries(expected).every(([k,v]) => Object.hasOwn(p,k) && p[k] === v);
}

// Treat provider credentials as opaque bearer values. The length bound is
// a local transport limit, not an assumption about GitHub token format.
export function isGitHubBearer(value: unknown): value is string {
  return typeof value === "string" && value.length >= 16 && value.length <= 8192 &&
    /^[A-Za-z0-9_.~+\/-]+={0,2}(?![\s\S])/.test(value);
}


// Recovery is intentionally restricted to the one independently reconciled
// HTTP 405 attempt on 2026-12-12. It is not a general retry mechanism.
export const confirmedDenial = Object.freeze({
  verifierRevision:"82d8b17c71ba668f0fc31544c071abd41ba20cb9",
  requestId:"ad850c8cc12e1897af78fd77fb5692483536b9a87163351bb8c5e669b947a2fc",
  protectionDigest:"5270075bb76c86d4702b9191c155196f58fb443c5a7cfe590b15e7b525f06ff2",
  image:"sha256:686e765c6ec1020f946ba08ab7892890b832ba7109c6f957d461266976d62128",
  observedMerge:"3d3f5597a2f53b0e72d05b0910c871dfa5b1ac5d",
});
const recoveryFiles = ["sandbox-exercise-attempt.json","sandbox-missing-check-proof.json","sandbox-negative-isolated-proof.json"];
function exactValue(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(expected)) return Array.isArray(actual) && actual.length===expected.length &&
    expected.every((value,i)=>exactValue(actual[i],value));
  if (expected!==null && typeof expected==="object") {
    if (actual===null || typeof actual!=="object" || Array.isArray(actual)) return false;
    const left=actual as Record<string,unknown>,right=expected as Record<string,unknown>;
    return Object.keys(left).length===Object.keys(right).length &&
      Object.entries(right).every(([k,v])=>Object.hasOwn(left,k)&&exactValue(left[k],v));
  }
  return actual===expected;
}
export function assertConfirmedDenialLedger(names: readonly string[], attempt: unknown, denial: unknown,
    negative: unknown, image: string, protectionDigest: string): void {
  const old=confirmedDenial;
  if (!exactValue([...names].sort(),[...recoveryFiles].sort()) || image!==old.image ||
      protectionDigest!==old.protectionDigest ||
      !exactValue(attempt,{version:1,repository:sandbox.repository,verifierRevision:old.verifierRevision,
        base:sandbox.base,head:sandbox.positive.head,tree:sandbox.positive.tree,requestId:old.requestId,
        protectionDigest:old.protectionDigest,image:old.image,verifierAppId:sandbox.verifier.appId,
        mergerAppId:sandbox.merger.appId,reviewerId:sandbox.reviewerId}) ||
      !exactValue(denial,{case:"missing-trusted-check-provider-probe",status:405,baseBefore:sandbox.base,
        baseAfter:sandbox.base,head:sandbox.positive.head,prOpen:true}) ||
      !exactValue(negative,{case:"negative-isolated",head:sandbox.negative.head,tree:sandbox.negative.tree,
        evidenceIssued:false,image:old.image,verifierRevision:old.verifierRevision,
        protectionDigest:old.protectionDigest,gates:[{id:"go-build",status:"passed",exitCode:0},
          {id:"go-test",status:"failed",exitCode:1}]})) {
    throw new Error("Recovery requires the exact confirmed-denial ledger and unchanged authority; stop and reconcile");
  }
}
// Provider-owned temporary SHA is not the source identity. Parent/tree
// checks and a fresh inventory are still mandatory before publication.
export function candidateMergeIdentity(value: unknown, candidate: SandboxCandidate): string {
  if(typeof value!=="string" || !/^[0-9a-f]{40}(?![\s\S])/.test(value) ||
      !/[1-9a-f]/.test(value) || value===sandbox.base || value===candidate.head) {
    throw new Error("Invalid synthetic merge revision");
  }
  return value;
}


// Independently observed published check from the second settled HTTP 405.
// This is a cleanup target, not a credential or a merge authorization.
export const stalePublication = Object.freeze({
  checkId:150576349928, appId:sandbox.verifier.appId,
  requestId:"eb1b1952c6b0dfe91cb04b3f36c615cd46599a52e00a0e6c17163fd68a4d57bb",
  contextDigest:"016812e4289a5597d10ecd4abea7dea4a5a90178c66744f545560e677d01022a",
  mergeCommit:confirmedDenial.observedMerge, head:sandbox.positive.head,
  verifierRevision:"482a840e7588d3f39c9abacdaac42a96e9c780be",
});
export function staleRevocationExpectation() {
  return {checkId:stalePublication.checkId,appId:stalePublication.appId,head:stalePublication.head,
    externalId:"mach:"+stalePublication.requestId+":"+stalePublication.contextDigest};
}
export function assertStalePublicationLedger(publication:unknown, attempt:unknown):void {
  const old=stalePublication;
  if(!exactValue(publication,{status:"published-at-observation",checkId:old.checkId,
      mergeCommit:old.mergeCommit,requestId:old.requestId}) ||
    !exactValue(attempt,{version:1,target:sandboxTarget(sandbox.positive),requestId:old.requestId,
      contextDigest:old.contextDigest,base:sandbox.base,head:old.head,tree:sandbox.positive.tree,
      mergeCommit:old.mergeCommit,checkId:old.checkId})){
    throw new Error("Stale publication or permanent merge attempt does not match reconciled history");
  }
}
