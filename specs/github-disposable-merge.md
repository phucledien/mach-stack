# Disposable one-shot merge controller — P4d2b2

Status: implementation CI verified and merged (PR #60); live execution pending. VERIFY-016d implementation
slice. Full live acceptance remains [the disposable proof matrix](../docs/github-disposable-proof.md).
See [ADR 0011](../docs/adr/0011-disposable-merge-controller.md).

The existing publish/revoke APIs now use the dedicated Checks token for
Checks GET and PATCH; reader credential for PRs, status and protection.
No privilege expansion. The dedicated App must have no content write
or administration. The separate merger token has contents write and no
checks write or administration. The operator must authenticate, scope and
hold each credential outside candidate control; strings alone do not
establish identity. Use short-lived installation tokens, not App keys in
candidate environments.

`mergeGitHubDisposableCandidate(directory, target, checkPolicy,
mergePolicy, tokens, evidence, loadCurrentAuthority)` is an opt-in
disposable experiment only. Do not use on production. The independent
operator approves target and config, publishes using the existing one-use
request/claim API, and calls merge with the same signed evidence and
current authority loader. No bearer publication receipt. Exact mergePolicy
is version 1, mode disposable-one-shot, mergerAppId, requiredChecks array
of {context, appId}; all required checks pinned and exactly match branch
settings. Read-only REST repository metadata establishes identity, owner type, public and
archived state. The fixed GraphQL repository query using the same reader
credential must independently match repository ID/name and explicitly return
autoMergeAllowed=false and squashMergeAllowed=true, with no GraphQL errors.
Missing REST settings are permitted only with this complete GraphQL proof;
contradictory REST settings, partial data or query errors fail closed.
Only public organization repo, squash enabled, auto-merge
disabled, classic branch protection and no repo/inherited rulesets.
Require strict checks, existing required reviews and no bypass allowances,
sole merger App restriction, no user/team entries, block creations,
no force push/deletion, admin enforcement. Settings observations are not
proof admins cannot change settings or bypass; keep configuration owners
independent and freeze mutations throughout the experiment.

The same local repository lock serializes publish/revoke/merge. Reverify
P4c current expected context and key; exact registered and consumed
record, expiry and claim (request/PR/base/head/tree/app) must match.
Read current PR, base, merge tree/parents and trusted reviews. Require
unique claimed successful trusted check on synthetic merge SHA and no
same-name HEAD check or required legacy status; ordinary source-pinned
checks must all be successful (merge if present, otherwise HEAD).
Do not accept neutral/skipped, stale or conflicting checks.
Recheck protection, base and current authority. Persist one permanent
per-repository attempt marker under the trusted ledger, then repeat
preflight, issue one synchronous PUT squash with exact expected HEAD.
Read merged PR, exact squash commit tree, single base parent and
current protected branch tip. Only then return merged-and-observed.
A missing result, timeout, rejection or mismatched postcondition is not
a pass; marker prevents any later automatic merge on this ledger.
Never delete marker to retry. Stop the actor and reconcile with operator.
No automatic rollback. Publication and revocation can still be used
by the operator; never treat them as merge authorization.

GitHub expected HEAD is not base CAS. Between last read and provider
mutation the proof depends on sole non-bypassing merge actor, provider
strict protection and frozen authority/configuration. No claim of atomic
distributed safety, automatic key rotation, production operation, or
live worker rejection. Live negative/positive controls are still needed.

## Approved design for successor (not active)

[ADR 0012](../docs/adr/0012-head-bound-provider-signal.md) approves phased implementation of a
separate HEAD-bound provider signal. [P4d2c.1](head-bound-authorization.md)
adds inactive authorization primitives only. This does not change the active
synthetic-only check contract, required gates or merge authority.

The separate [P4d2c.2 candidate](head-bound-publication.md) adds v2
publication/revocation APIs only. The active v1 provider path and all
its requirements are unchanged; no v2 merge path or activation.
