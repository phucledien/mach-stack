import { createHash, createPublicKey, sign, verify } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { canonicalEvidenceJson, EVIDENCE_DOMAIN, evidenceSignatureInput, prepareTrustedEvidence } from "../../domain/trusted-evidence.ts";
import type { TrustedEvidence, TrustedEvidencePayload } from "../../domain/trusted-evidence.ts";
import { runIsolatedRequiredGates } from "./isolated-gates.ts";
import type { IsolatedResult } from "./isolated-gates.ts";

export type EvidenceInfrastructure = Readonly<{
  repository: string; workspaceParent: string; gitExecutable: string; dockerExecutable: string;
}>;
export type TrustedEvidenceIssue =
  | Readonly<{ status: "issued"; evidence: TrustedEvidence }>
  | Readonly<{ status: "not-issued"; observation: IsolatedResult }>;

const digest = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
function publicIdentity(key: KeyObject): string {
  if (key.type !== "public" || key.asymmetricKeyType !== "ed25519") throw new Error("Expected trusted Ed25519 public key");
  return createHash("sha256").update(key.export({ type: "spki", format: "der" })).digest("hex");
}
function message(payload: TrustedEvidencePayload): Buffer {
  return Buffer.from(EVIDENCE_DOMAIN + canonicalEvidenceJson(payload), "utf8");
}

/** Trusted host entrypoint. Never accepts a supplied gate report or a candidate key.
 * The private key remains on the independent host and is not mounted or inherited.
 */
export function issueTrustedEvidence(expected: unknown, infrastructure: EvidenceInfrastructure,
    privateKey: KeyObject): TrustedEvidenceIssue {
  if (privateKey.type !== "private" || privateKey.asymmetricKeyType !== "ed25519") {
    throw new Error("Expected trusted Ed25519 private key");
  }
  const { payload, active, approvals } = prepareTrustedEvidence(expected, digest, publicIdentity(createPublicKey(privateKey)));
  const observation = runIsolatedRequiredGates({
    snapshot: {
      repository: infrastructure.repository, workspaceParent: infrastructure.workspaceParent,
      gitExecutable: infrastructure.gitExecutable, base: payload.base, head: payload.head,
      policy: active.ownershipPolicy, approvals, expectedTree: payload.tree,
      requireUnchangedProtectedInputs: true,
    },
    dockerExecutable: infrastructure.dockerExecutable, image: active.image,
    profile: active.profile, requiredManifest: active.requiredManifest,
  });
  if (observation.status === "denied" || observation.report.status !== "passed") {
    return { status: "not-issued", observation };
  }
  if (observation.tree !== payload.tree || observation.image !== payload.image ||
      observation.profile !== payload.profile || observation.ownership.status !== "authorized" ||
      observation.ownership.project !== payload.project || observation.ownership.policyRevision !== payload.policyRevision ||
      observation.ownership.base !== payload.base || observation.ownership.head !== payload.head ||
      observation.ownership.missingOwners.length !== 0 ||
      observation.ownership.changes.some(change => change.owners.length > 0) ||
      observation.report.gates.length !== payload.gates.length ||
      observation.report.gates.some((gate, i) => gate.id !== payload.gates[i]?.id ||
        gate.status !== "passed" || gate.exitCode !== 0 || gate.signal !== null ||
        gate.stdout.truncated || gate.stderr.truncated)) {
    throw new Error("Incomplete or inconsistent isolated observation");
  }
  const signature = sign(null, message(payload), privateKey).toString("hex");
  return { status: "issued", evidence: { payload, signature } };
}

/** Verify only against independently obtained current context and pinned key.
 * No execution, candidate-supplied key discovery or legacy receipt fallback.
 */
export function verifyTrustedEvidence(expected: unknown, evidence: unknown, publicKey: KeyObject): TrustedEvidencePayload {
  const { payload } = prepareTrustedEvidence(expected, digest, publicIdentity(publicKey));
  const signature = evidenceSignatureInput(evidence, payload);
  if (!verify(null, message(payload), publicKey, Buffer.from(signature, "hex"))) {
    throw new Error("Invalid trusted evidence signature");
  }
  return payload;
}
