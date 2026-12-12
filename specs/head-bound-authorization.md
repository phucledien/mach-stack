# HEAD-bound authorization contract — P4d2c.1

Status: P4d2c.1 verified and merged (PR #68); see ROADMAP.md. Part of VERIFY-016d;
not a live enforcement result. Design approved by project owner in
[ADR 0012](../docs/adr/0012-head-bound-provider-signal.md). Existing v1
synthetic-only APIs, gate plans, signatures and behavior remain unchanged.
No CLI, provider adapter, check publication, revocation, merge, migration
or protection change in this slice.

## Authority inputs and version

The configured Node API exposes three separate primitives:

- registerHeadBoundRequest(directory, target, expectedTemplate, policy,
  publicKey, ttlMs) -> registration + expected.
- consumeHeadBoundAuthorization(directory, target, evidence,
  loadCurrentAuthority, observeCurrent) -> durable claim.
- revalidateHeadBoundAuthorization(directory, target, evidence,
  loadCurrentAuthority, observeCurrent) -> historical claim + fresh observation.

The independent authority supplies repository ID/name, PR number, base
ref (existing MergeTarget), complete P4c expected context without
requestId, current pinned Ed25519 public key and exact v2 policy.
The policy is version 2, protocol head-bound-v2, verifierAppId,
mergerAppId, reviewerIds, minimumReviews, protectionDigest and
requiredChecks [{context, appId}]. Require separate verifier/merger App
IDs, unique trusted human reviewer IDs and positive review quorum,
bounded exact source-pinned required check set including
mach/trusted-evidence-head-v2 from verifier App and at least one ordinary
required check. Reject v1 trusted context, merger-owned checks, missing,
duplicate, unknown or malformed policy data. Canonicalize unordered
reviewer IDs and check set. Policy is an independently reviewed input,
not candidate data or an assertion that actual provider settings match.
Protection digest must be independently computed from the approved
provider protection snapshot; P4d2c.2/.3 must implement and verify that
snapshot and actual settings. Do not remove required native gates.

Registration generates an independent fresh 256-bit random challenge,
not a caller-supplied request or evidence-derived challenge, and returns
the complete expected P4c context for isolated execution. Operator must
retain independent expected context; never reconstruct it from evidence.
Existing issueTrustedEvidence executes the full isolated manifest and
signs its unchanged v1 payload; existing verifyTrustedEvidence verifies
the signature against the exact current context and key. No v1 evidence,
registration or claim import or conversion into the v2 ledger.

Registration binds version/protocol, exact target, base, HEAD, tree,
verifier revision, key ID, challenge, full canonical P4c payload digest
(includes approvals and required plan), canonical v2 policy digest,
active and target contract digests, plan digest, authority clock issue
and expiry times (1–3600000 ms). Context digest is SHA-256 of
"mach/head-authorization/v2\0" followed by the canonical registration
fields excluding contextDigest. P4c still rejects unequal active/target
contracts and non-null transitions. Use existing bounded canonical JSON.

## Durable replay boundary

Use only a fresh, canonical, private mode-0700 Linux ledger, one
independent authority host and one ledger per repository, not one per
PR or base ref. No migration or reset of the original sandbox ledger.
On first registration initialize a v2 repository identity marker in an
otherwise empty directory under the existing repository-ID lock. Reject
legacy/unknown files, another repository, or missing/corrupt marker.
Only supported v2 files and that lock are accepted, with bounded
inventory. This is a conservative local filesystem boundary; it cannot
discover other ledgers/hosts or prevent an administrator creating them.
Do not use v1 APIs with a v2 ledger; the v2 side rejects legacy files.

Reserve exact HEAD per repository before writing the request registration.
This is intentionally stricter than burning at publication: a failed
verification, partial write, expiry or unsuccessful consumption still
burns that HEAD. Require fresh candidate revision for another attempt.
No overwriting, deleting or automatic repair of a reservation, consumed
request or claim. Separate versioned names:

- head-v2.authority.json
- head-v2.REQUEST.registered.json
- head-v2.REQUEST.consumed.json
- github-REPOID-HEAD.head-v2.reserved.json
- github-REPOID-HEAD.head-v2.claim.json

Use the existing durable exclusive create, no-follow, mode-0600, fsync
file/directory and bounded canonical read helpers. Reuse repository lock;
a stale lock blocks progress. Registration, consumption and revalidation
are serialized on this ledger. Partial registration or consumption is
nonpassing; never reconstruct a missing consumed record from a prior
claim, retry using a new ledger or remove files.

## Claim and fresh observation

The authority loader returns expected context, public key and policy.
Before and after the asynchronous independent observation, reconstruct
the payload and registration from those inputs, verify signature, expiry
and exact reservation, compare full context. The trusted observation port
returns exactly {observation, protectionDigest}, where observation is
the existing normalized MergeObservation and protectionDigest is the
independently observed approved protection digest. The P4d2c.2 candidate [provider adapter](head-bound-publication.md) must check complete actual protection, source pins, sole merger,
exact independent review and stability of reads within each observation.
This slice validates the port contract, not raw GitHub state. Never expose
this port to untrusted workers.

Require same repo/PR/ref, open non-draft mergeable PR, affirmative
independent review, current base equal signed base, signed HEAD and
exact tree, distinct synthetic merge SHA, equal synthetic tree and ordered
parents [base, HEAD]. Consume request and record one permanent v2 HEAD
claim, both exact canonical records. Claim status is
head-claimed-at-observation, version 2, registration, historical normalized
observation, consumption time, external ID
mach:head-v2:REQUEST:CONTEXT_DIGEST. No provider check ID or merge token.

Revalidation rebuilds current registration and verifies both exact
consumed record and claim. A refreshed synthetic SHA can differ from
the historical SHA only because both normalized observations are
independently validated against the same exact base/HEAD/tree/parents;
the historical record is never rewritten. Reject expired claims,
clock rollback, policy/key/contract changes, withdrawn review, wrong
PR or changed base/head/tree, partial/corrupt records and missing
observation. There is no publication or merge authority in the result.

## Acceptance and follow-up

Fixtures exercise complete context and canonical policy, invalid source
policy, new challenge, v1 separation, cross-PR/ref/base HEAD reservation,
signature and key/contract rotation, protection and review drift, expiry,
synthetic regeneration vs real revision drift, partial records, concurrent
operations and restart replay. Existing v1 tests and all required CI
remain mandatory. No provider operations in this slice. Actual check
inventory, revocation, merge attempt, provider observation, authority
rotation serialization, anti-spoof and live worker proof belong to
P4d2c.2–.5. No claim of atomic base CAS, distributed safety or live
liveness. Full existing VERIFY-016d acceptance remains mandatory.
