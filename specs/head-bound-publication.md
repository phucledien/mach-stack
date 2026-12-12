# HEAD-bound GitHub publication and revocation — P4d2c.2

Status: verified and merged (PR #69); see ROADMAP.md. VERIFY-016d implementation slice, not
live enforcement. Approved [ADR 0012](../docs/adr/0012-head-bound-provider-signal.md)
and [P4d2c.1](head-bound-authorization.md). No modification of the active
v1 check name, v1 publication/revocation/merge behavior, operator CLI,
credentials, gates or repository protection. P4d2c.2 itself adds no merge endpoint; see [P4d2c.3](head-bound-merge.md) for the separate inactive controller.

## Explicit native API

publishGitHubHeadBoundCheck(directory, target, tokens, evidence,
loadCurrentAuthority) -> version 2 head-published-at-observation result.

revokeGitHubHeadBoundCheck(directory, target, head, tokens) -> version 2
head-revoked-at-observation result.

The independent authority supplies a fresh repository-scoped v2 ledger
and the P4d2c.1 registered exact context, separate read-only token and
dedicated Checks-write App token. The adapter does not mint credentials;
their scope, identity and custody remain trusted deployment prerequisites.
Both APIs use only bounded fixed-origin GitHub API calls, no redirects,
no automatic retry or arbitrary check-ID target. No merger token.

## Provider observations

Require public nonarchived organization repository, exact repo ID/name,
auto-merge disabled and squash enabled through existing REST + fixed
read-only GraphQL observation. No repository/inherited rulesets in this
classic-protection slice. Require strict up-to-date checks, no admin
bypass, force push/deletion, locked branch or review bypass allowances,
block creations, stale review dismissal, last-push approval, minimum
review quorum, sole expected merger App with no users/teams. Check exact
required context set and source App IDs against canonical v2 policy,
including mach/trusted-evidence-head-v2 and all ordinary required checks.
V1 is not a valid v2 trusted context.

The reviewed policy's protectionDigest is SHA-256 of the existing Mach
canonicalEvidenceJson encoding of the complete REST protection response,
not JSON.stringify property order or a caller asserted digest of a
subset. Reject any difference; benign provider metadata/order changes may
require a new reviewed authority configuration and candidate. Use the
same reader credential throughout. Re-read settings, PR identity and
base, check actual independent exact-HEAD reviews, verify signed tree
and ordered synthetic parents. Require stable reads inside each
observation. Reconstruct independent expected context, key and policy
before/after observations via P4d2c.1. Source pins and actual settings
observations are not evidence that an administrator cannot change them.

## One authority lock and provider lifecycle

Reuse the existing repository lock over consumption, publication,
revalidation and revocation, without nested acquisition. Preserve v2
reservation/registration/consumption/claim records. Maintain an immutable
record per distinct observed synthetic SHA (bounded to 32 per HEAD).
Every inventory reads exact HEAD and all known synthetic SHAs, with
filter=all and bounded completeness. Reject v1/v2 same-name checks on
unused HEAD, v2 checks on any synthetic history, legacy trusted/required
commit statuses, duplicate/conflicting identities and incomplete
inventories. Ordinary required CI must be completed/success from the
pinned source on current HEAD or current synthetic SHA; conflicting
ordinary records on either are nonpassing. No neutral/skipped success.
Synthetic regeneration is admissible between phases only if exact
context/parents/tree remain valid. A changed SHA inside an inventory
window stops the attempt rather than omitting an inventory.

Consume the one-use signed request, persist exact canonical publication
intent (version/protocol/target/HEAD/App/request/context/expiry/normalized
policy) before POST, create an explicitly in_progress check on exact
HEAD, verify returned check ID/name/App/HEAD/external ID/state and record
created identity. Reobserve current authority and inventories; require
exact claimed in-progress check, then PATCH completed/success. Reobserve
again (including exact GET and inventory); persist publication result only
after complete success and return it. An error/timeout/expiry after any
write burns the attempt; never automatically retry, never infer success
from an HTTP response alone. A missing published record is nonpassing.

Additional immutable ledger records, keyed by repository and HEAD under
the existing v2 namespace: publication, created, published, seen-SHA,
revocation, revoked. Keep all historical records; no migration or rearm.
The future controller must require exact published record and claim,
fresh provider identity and no revocation/uncertainty. This slice does
not itself grant merge permission.

## Revocation and uncertainty

Revoke only the exact durable publication intent and consumed claim on
the specified HEAD. Reconstruct the registration digest and validate the
normalized policy digest against registration; check stored reservation,
consumed record and claim. Cleanup does not require an unexpired request
or current evidence key (denial must remain possible after rotation).
Read exact repo identity and unique same-name v2 check inventory; verify
claim name/App/HEAD/external ID/check ID and any recorded created/published
identity before mutation. Conflicting v1 or status records do not select
a cleanup target; ambiguous v2 checks refuse cleanup. Store irreversible
revocation marker before PATCH failure; re-read exact check and inventory,
record completed/failure proof. If a revocation marker exists, never
repeat the provider write; only an independently observed exact failure
can be recorded/reconciled. Revalidation refuses a revoked or uncertain
revocation claim. A lost create/success response can be reconciled only
to the exact durable intent; missing/ambiguous check fails closed.
On uncertainty disable merge actor and reconcile with the independent
operator; a provider failure observation is not proof of absence of a
delayed write or an atomic distributed merge lock.

## Acceptance and limitations

REST fixtures exercise exact source pins, complete checks, unchanged
protection/approval/base/tree/parents, equivalent regeneration and old
synthetic conflicts, no downgrade, nonpassing-first, fresh authority,
lost responses, exact revocation after expiry, no retry and repository
lock spanning provider writes. Existing v1 tests and all CI remain
mandatory. No live v2 publication, repository migration or activation
in this slice. P4d2c.3 must establish the controller and its independent
authority boundary; P4d2c.4/.5 must complete adversarial and real GitHub
safety/liveness proof before any deployment. Preserve the original
sandbox and spent v1 ledger.
