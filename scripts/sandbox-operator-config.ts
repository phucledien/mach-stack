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
export function assertSandboxArgs(args: readonly string[]): { mode: "verify" | "exercise"; directory: string } {
  if (args.length !== 2 || (args[0] !== "verify" && args[0] !== "exercise") ||
      typeof args[1] !== "string" || !args[1].startsWith("/") || args[1].includes("\0")) {
    throw new Error("Usage: node scripts/sandbox-operator.ts verify|exercise /absolute/private/authority");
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
