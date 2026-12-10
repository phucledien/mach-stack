# Independent merge eligibility and replay protection (P4d1)

Status: verified and merged; see P4d1 evidence in ROADMAP.md. VERIFY-016a.
See [ADR 0008](../docs/adr/0008-merge-eligibility-ledger.md),
[VERIFY-015](trusted-evidence.md) and [contract transitions](contract-transitions.md).

This is the decision and request-consumption slice, not a GitHub integration
or permission to merge. The independent controller (not the agent) is the
caller. It supplies current authority context, pinned current verifier key,
a private durable ledger directory and a trusted observation port. Never
derive any of those from candidate output, PR labels or evidence itself.

## Registration and freshness

`registerMergeRequest(directory, target, expected, publicKey, ttlMs)`
registers a fresh authority-generated 256-bit random challenge before the
verification attempt. The target is an exact object with repository
(lowercase owner/name matching P4c project), immutable numeric repositoryId,
positive pullNumber and explicit baseRef. Same-repository GitHub PRs and
40-hex Git commit/tree identities only in this slice. The independently
expected P4c payload is reconstructed with the pinned Ed25519 public key.
The registered context digest is SHA-256 of its canonical payload JSON
(including requestId, key, current contract, verifier and plan). Store the
target, context digest, key ID, challenge and trusted issue/expiry epoch
milliseconds. Lifetime is 1–3,600,000 ms; no caller-supplied timestamp.
Never recycle challenges.

The Linux adapter requires a preexisting, canonical absolute directory
owned by the controller OS identity with mode 0700. The authority controls
its parent, filesystem, clock and access. One immutable registration file
and one immutable consumption file per challenge, mode 0600, exclusive
create, no symlink following, fsync file and directory before success.
Registration reads are bounded and canonical. Corrupt or partial records,
missing registrations, expiry, duplicate registration, IO failure or
existing consumption record are nonpassing. Concurrent consumers of the
same request race on the exclusive create; at most one receives eligibility.
Never delete or overwrite spent records. Crash after consumption burns the
request; retry uses a new independent request and new evidence. No durable
queue, distributed ledger, rollback-resistant hardware or automatic expiry
deletion; backups/restoration and retention must preserve spent challenges
or fail closed. Only trusted local filesystems with durable exclusive create
and fsync semantics are supported.

## Eligibility

`consumeMergeEligibility(directory, target, expected, evidence,
currentPublicKey, observeCurrent)` verifies P4c against independent current
context and the current pinned key; rotation invalidates prior registrations.
The context must match the unexpired registration. Only equal active/target
contracts and null transition are supported. The trusted observer reads
current GitHub state and independent review decisions after signature and
registration validation, not from the PR-supplied data. Its exact normalized
object contains target, headRepositoryId, state, draft, mergeable,
reviewsSatisfied, base, currentBase, head, headTree, mergeCommit, mergeTree,
mergeParents. Require:

- exact immutable repository/PR/base ref, same repository head, open
  non-draft mergeable PR and affirmative independent review decision;
- PR base equals current protected branch tip and signed base, PR head
  equals signed head, and head tree equals the signed candidate tree;
- distinct synthetic test merge commit, exact signed merge tree, and
  ordered parents [base, head] (base ancestor candidate profile).

Unknown, incomplete or mismatched observation fails closed. Recheck
registration and expiry after observation, then consume once durably.
Return eligible-at-observation with observed revisions, contract digests,
request/context identity, consumption time and original expiry. This is not a transferable
merge token, provider check, or proof of a later merge. Calling the same
API again fails, even after restart. The observer port is trusted and
must not return cached/unverified state. The controller must independently
select current expected contract and key; revocation and authority storage
are operational responsibilities, not a candidate API.

## P4d2 enforcement boundary

Actual GitHub read adapter, source-pinned independent check publication,
repository protection, deployment and integration are next. An expected
HEAD argument alone does not prevent a base-change race. Before provider
publication or merge, revalidate current authority and revisions and use
provider-enforced strict up-to-date/merge-queue or equivalent race-safe
mechanism; otherwise refuse. Never give worker credentials admin/bypass
rights, allow same-name spoofed checks, or use this decision as a long-lived
approval. Reconcile uncertain provider outcomes before retry; preserve
consumption records. No actual GitHub mutation/protection is performed by
P4d1. P5 transition activation needs separate verified compare-and-swap.

Acceptance: exact eligible case, wrong repository/PR, stale base/head/tree,
wrong merge parents, unknown state/draft/review, signature and contract
mismatch, key rotation, expired/unknown challenge, corrupt ledger,
concurrent and restart replay, no consumption after ordinary validation
failure; existing full CI remains mandatory.
