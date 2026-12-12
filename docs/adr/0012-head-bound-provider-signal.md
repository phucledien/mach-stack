# ADR 0012 — HEAD-bound provider signal with exact-context merge authority

Status: **Design approved by project owner 2026-12-12; phased implementation only. Not activated.**
Requirement: VERIFY-016d remains pending. This approved design does not supersede
the active synthetic-only publication, claim, or merge controller contract.

## Context and evidence

On 2026-12-12, sandbox PR #1's first merge PUT returned HTTP 405 with
unchanged main; GitHub regenerated the synthetic merge SHA. A reconciled
second attempt used fresh request eb1b1952… and published check
150576349928 from App 6170607 successfully on 3d3f559…; its merge PUT
also returned 405. Independently observed current synthetic dd1e2f1…
has the same tree and ordered base/head parents; trusted success remains
on the previous SHA and the current SHA has no checks. Neither attempt
merged. The precise cause of 405 and timing of regeneration are not
proven. Do not retry or overwrite the existing ledger or success check.
The old exact claim has since been revoked using the current protocol
(PR #67, operator exit 0 and independently observed completed/failure).
Keep the old ledger permanently.

GitHub documents HEAD versus test-merge check selection, and successful
conclusions including neutral/skipped. Its merge REST SHA condition binds
PR HEAD, not base, tree, contract or request. A merge queue provides a
different merge-group verification lifecycle; it is not interchangeable
with the current PR-only verification.

## Approved design decision

For a narrowly scoped MVP, evaluate a separate, explicitly versioned
HEAD-bound provider signal backed by a serialized independently operated
merge controller. HEAD is stable across provider synthetic regeneration
when base, HEAD and verified tree remain unchanged. HEAD alone is never
authorization. Keep the current v1 synthetic path unchanged until a
separate reviewed implementation and migration plan passes live proof.

Use an independently configured distinct versioned check context (proposed
mach/trusted-evidence-head-v2) and separate versioned claim namespace.
No fallback from v1 to v2, no dual success used to satisfy a gate, no
conversion of prior v1 evidence or claims to v2. Any protection change
requires a separate operator-approved migration on a fresh disposable
repository/candidate with equivalent mandatory source-pinned checks,
review gates and restrictions; no interval with protection disabled.
Production remains out of scope.

## Authorization invariants

1. Reconstruct from independent expected context, never candidate input:
   immutable repository ID/name, base ref, PR number, base and HEAD SHA,
   verified tree, verifier revision, full active/target contract digest,
   approved gate plan, evidence key fingerprint, request challenge and
   registration expiry, review/protection policy and App identities.
   Keep P4c evidence and P4d1 registration binding; version/domain-separate
   the new claim and bind the full context digest plus target and expiry.
   No unapproved contract transition or skipped required gate.
2. Stage exact Git objects and execute every required gate in the existing
   isolation boundary. Revalidate signed evidence and registration; consume
   once before any publication. Durable one-use claim keyed by repository,
   HEAD and protocol, bound to PR/base/tree/request/digest and App.
   A HEAD can be shared by multiple PRs or reused after base changes:
   conservatively forbid reusing that HEAD across any context on this
   ledger, even after revocation, check history loss or expiry. Require a
   fresh candidate revision for a new context. No reuse of the old ledger
   to rearm an ambiguous or settled merge attempt.
3. Require up-to-date HEAD, exact verified tree, current base, ordered
   synthetic merge parents [base, HEAD] and equal synthetic tree. Refresh
   synthetic SHA only as a provider observation, not as authority; require
   stable reads within each observation. Regeneration with identical
   parents/tree is admissible only in the proposed v2 protocol. Any change
   to base, HEAD, tree, review, policy, key, contract, expiry or request
   identity fails closed. Unavailable/incomplete observations fail closed.
4. Create a unique nonpassing check on exact HEAD using only dedicated App
   credentials. Verify identity and durable claim, refresh the complete
   context, then mark success. Require exact check ID/name/App/HEAD/
   external ID and completed success, not neutral/skipped. Reject all
   conflicting same-name checks/statuses across HEAD/current synthetic and
   known prior synthetic observations. Never assume GitHub will select HEAD
   when test-merge statuses exist; measure actual provider behavior and
   stop if the required-check surface cannot enforce the intended signal.
5. Keep required native CI and independent exact-HEAD review, strict
   up-to-date protection, no bypass/admin exemptions, force push or
   deletion, no auto-merge, queue or additional protected writers. Only
   independent merger App may update protected base; no worker access to
   admin, merge or check credentials. Provider source pinning and actor
   restrictions must be tested with a real non-admin worker, not the
   existing admin connector. Settings/custody are trusted assumptions.
6. Serialize publication, revocation, authority changes and final merge
   under one durable authority boundary. Freeze configuration/credentials
   across attempt; reverify all context and exact current successful
   check immediately before a single expected-HEAD squash PUT. Persist
   an immutable attempt record before provider write. No retries, direct
   push workaround, admin bypass, force merge or auto-rearm. Inspect exact
   merged PR, base parent, tree and protected tip; postcondition mismatch
   is an incident, not a proof of preventive safety.
7. Expiry, cancellation, withdrawal, base/key/contract changes or uncertain
   provider outcome disable merge authority and require exact claimed check
   revocation and reconciliation. A HEAD success may remain reusable by
   GitHub while logically expired; the controller, not GitHub check state,
   enforces the request and PR binding. No claim of atomic base CAS or
   distributed race safety. If exclusive protected writes and serialized
   authority cannot be established, refuse this protocol.

## Alternatives and consequences

- Keep synthetic-only: strongest current exact provider SHA binding, but
  observed regeneration blocks liveness. Do not relax guards to force it.
- HEAD-bound: simpler independent controller for one disposable PR, but
  weaker provider-level context binding; exclusive merger and replay
  prevention become essential. GitHub selection and merge liveness still
  require empirical proof. No guarantee this fixes 405.
- Merge queue: provider-owned merge-group integration can bind combined
  queued changes and base; evaluate separately if exclusive direct merge
  assumptions or HEAD selection fail. Requires merge_group checks, queue
  membership/actor controls, evidence for actual group tree, invalidation
  and complete live acceptance. Do not use queue as a bypass.

## Phased implementation and review before activation

P4d2c.1 adds the inactive [versioned authorization contract](../../specs/head-bound-authorization.md).
For the initial disposable scope, reserve HEAD at registration (stricter
than reservation at publication): even a failed verification or crash
burns that HEAD for this ledger. Generate the v2 request challenge inside
the independent registration API, before P4c execution. Use a fresh
repository-scoped v2 ledger, not the spent v1 experiment ledger. Preserve
P4c signature format; the fresh challenge binds it to the new independently
registered context, and the v2 registration/claim digest is domain separated.
P4d2c.1 is verified and merged (PR #68). [P4d2c.2](../../specs/head-bound-publication.md) is verified and merged (PR #69). [P4d2c.3](../../specs/head-bound-merge.md) adds an explicit inactive disposable controller, a repository-wide spent marker, and strict postconditions. P4d2c.3 is verified and merged (PR #70). [P4d2c.4](../head-bound-adversarial-evidence.md) verified and merged (PR #71). [P4d2c.5 deployment plan](../head-bound-live-deployment-plan.md) awaits review; no activation authorized. External configuration and key changes must be frozen by the independent operator; the local lock is not a distributed authority CAS. Design approval does not authorize activation.

## Acceptance before activation

Separate reviewed spec/implementation PR(s), no change to existing tests
or required gates. Fixture tests must cover exact context, synthetic-only
regeneration vs base/tree drift, wrong source/duplicate/legacy status,
neutral/skipped, cross-PR same HEAD, old-base success, expired request,
withdrawn review, key/contract rotation, v1/v2 downgrade, ledger replay,
concurrent publication/revocation/authority changes and uncertain writes.

After old check reconciliation, use a fresh disposable candidate/repo and
reviewed isolated authority. Demonstrate actual GitHub selection and
ordinary CI coexistence, non-admin worker push/merge rejection even with
valid success, source spoof rejection, missing check rejection, stale
and revoked check rejection, positive exact authorized merge, actual
parent/tree/tip, and full existing VERIFY-016d matrix. Preserve redacted
provider evidence. A 405 alone does not prove the precise rejection
reason. Do not mark P4 complete until safety AND liveness are established.
No production protection change without separate approval.

## References

- https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks
- https://docs.github.com/en/rest/pulls/pulls#merge-a-pull-request
- https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue
