# Exclusive HEAD-bound merge controller — P4d2c.3

Status: verified and merged (PR #70); live proof pending. Part of VERIFY-016d under
[ADR 0012](../docs/adr/0012-head-bound-provider-signal.md). Separate from
the active v1 synthetic path. No CLI wiring, actual v2 activation,
migration or branch protection changes in this slice.

## Entry and independent authority

mergeGitHubHeadBoundCandidate(directory, target, mode, tokens, evidence,
loadCurrentAuthority) -> version 2 head-merged-and-observed result.

Explicit mode disposable-head-v2 only. Three distinct credentials:
reader, dedicated verifier Checks-write App and independent merger
Contents-write App. This is an authority-host API, not a worker endpoint.
Token strings alone do not prove identity/scope. The operator must
independently mint and authenticate exact repo-scoped credentials, keep
exclusive merger custody, use one private Linux repository ledger and
freeze external authority, review/settings and credential mutations
throughout the attempt. The shared lock serializes local v2 publication,
consumption, revalidation, revocation and merge; external admins and
provider updates are not controlled by the lock. Do not deploy if this
boundary cannot be established. Separate live worker and actor proofs
are required before activation.

## Fresh decision and one-shot provider call

Hold the existing v2 repository lock across all reads, durable records,
provider mutation and postconditions. Require fresh P4c signature and
current authority policy, exact registration/reservation/consumption
and claim, unexpired request, exact completed publication, created
identity and publication intent. Do not accept an earlier returned
receipt as a bearer grant. Reject revoked or uncertain revocation.
Re-read real v2 classic protection, exact required source pins, sole
merger App restrictions, absence of bypass/rulesets/auto-merge,
independent reviews, exact base, HEAD, verified tree and ordered
synthetic parents. Require complete HEAD and known synthetic history
check/status inventories, exact successful HEAD check and ordinary
required CI success. Reject conflicting v1/v2 signals, missing or
neutral/skipped checks and any changed authority. Equivalent regenerated
synthetic SHA is admissible between stable inventory windows, never
inside an incomplete observation. Preserve observed synthetic history.

After successful fresh preflight persist a repository-wide permanent
merge-attempt marker (not per HEAD or PR). Revalidate again under the
same lock before issuing one synchronous squash PUT with expected HEAD.
Any failure after marker burns the entire disposable ledger, including
a second preflight rejection before the PUT. No automatic retry, no
direct push, bypass, rearm or deletion. A spent ledger blocks new
registration/consumption/publication and merge, but revocation remains
available for exact cleanup. Read-only claim inspection is not a merge
authorization. Partial records fail closed.

On a successful provider response, read actual squash commit, exact
merged PR and protected branch tip. Require one parent matching registered
base, exact verified tree, exact PR HEAD and merged commit, protected tip
equal returned commit. Only then persist immutable merged result and
return head-merged-and-observed. No success on missing or mismatched
postconditions. A 405/timeout/lost response or unexpected postcondition
is an incident: disable merger actor, preserve marker and all evidence,
independently reconcile provider state and revoke exact stale success
as appropriate. No automatic rollback.

Additional records (one per repository, not candidate):

- github-REPOID.head-v2.merge-attempt.json
- github-REPOID.head-v2.merged.json

The attempt record binds target, request/context, check ID, base, HEAD,
tree and initial preflight synthetic observation. The merged record binds
target, request/context, check ID, base, HEAD, actual commit and tree.

GitHub expected-HEAD PUT is not base CAS. Postcondition verification
detects an incident but cannot prevent an external unauthorized write.
Provider source selection and sole protected writer guarantees must be
established by actual GitHub tests. Do not treat fixtures, settings
reads or a successful check as sufficient for live safety/liveness.

## Acceptance and follow-up

Fixtures cover exact published records, missing/uncertain publication,
invalid credentials/mode, stale base/tree/review/protection/authority,
wrong/duplicate/nonpassing checks, old synthetic conflicts, regenerated
equivalent SHA, expiry/revocation, second preflight failure, denied and
lost merge responses, permanent spent ledger, concurrent revocation and
merge, exact positive parent/tree/tip and mismatched postconditions.
Preserve v1 and all existing gates and CI. [P4d2c.4 adversarial suite](../docs/head-bound-adversarial-evidence.md) and
P4d2c.5 independently approved fresh disposable deployment must still
establish full VERIFY-016d proof. Do not use the original sandbox ledger
or activate v2 now.
