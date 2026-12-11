# Disposable GitHub enforcement proof — VERIFY-016d (pending)

## Status and boundary

No live protected repository, dedicated check App or merge actor has
been provisioned. On 2026-12-11 the connected integration could read
mach-stack/main (protected=false), but detailed protection returned
HTTP 403. Available actions do not create a repository, configure an
App or change protection. Never grant the coding agent an admin token
as a workaround. No main settings were changed. REST fixtures are not
live enforcement evidence.

Use a disposable **organization-owned** repository, not mach-stack,
so restricted push/merge actors can be tested. Pin its immutable
repository ID and base ref. Use only fixture source and test keys.
Keep secrets in the operator's separate authority host, never in
the candidate tree, workflow logs, or chat. Do not use this repository
for production or promote successful checks into production.

## Identities and setup (operator only)

- Worker: content/PR branch access only; no administration, Checks
  write on the dedicated App, protected branch update, bypass or
  access to verifier, ledger or controller credentials.
- Reviewer: separate trusted human identity; exact HEAD approval.
- Read-only authority credential: contents, PRs, Checks, commit
  statuses and administration read, restricted to disposable repo.
- Dedicated check App: Checks write, metadata read; no content
  write or administration. Install only on disposable repo.
- Merge actor: separate independently operated identity with only
  necessary contents/PR access. No checks write or admin/bypass.
  Restrict protected branch updates to this actor alone (including
  merge paths); no untrusted actors, queues, auto-merge or bypasses.
- Configuration owner: independent administrator; review settings,
  manage App installation, never use admin bypass to pass a probe.

Configure strict current-base required checks pinned to the App,
preserving all existing verification gates, PR reviews, stale review
dismissal, last-push approval, no admin bypass, no force push/deletion,
no review exemptions. Verify effective branch/rules protections and
organization-level actors. Test that the merge actor cannot bypass
required checks even with its contents permission. Credential separation
requires verified provider permissions and operational custody, not merely
different token strings. Bootstrap source pinning on a throwaway commit,
not a candidate under test. Keep all actor and credential IDs recorded,
not secret values.

## Race safety requirements

Before implementing or enabling a merge endpoint, prove exclusive
protected branch mutation and serialize merge attempts and authority
changes through one independently operated controller. Hold that
boundary across fresh evidence validation, exact current base/head/tree,
exact current PR and reviews, current check ID/source/conclusion,
nonexpired request, merge request with expected HEAD, and verification
of resulting parent/tree. The GitHub expected HEAD parameter alone
does not bind the base or active contract. Strict required checks alone
do not bind a PR or request lifetime. Do not treat GitHub check success
as bearer permission. If exclusive mutation cannot be enforced,
use a verified provider merge-queue integration with equivalent
freshness guarantees or refuse this mode. No auto-merge is implemented
in the current slice.

Expiry, key/contract rotation, review withdrawal, candidate/base
movement, failed/uncertain provider calls and operator cancellation
must prevent the controller from merging. Revoke known prior check
attempts via the claim API. On uncertainty disable the merge actor
and reconcile provider state before any further write. Do not merely
retry. Revocation is not an atomic merge lock.

## Required live proof matrix

Record repo ID, exact configuration digest, actor IDs and permissions,
PR number, base/head/merge SHA and tree, signed evidence/request ID,
check ID, HTTP outcome (redacted), final branch tip and parent/tree
for every case. Capture real provider observations before and after.
Expected failures must show actual rejected merge and unchanged tip,
not just an SDK exception.

| Case | Required observation |
| --- | --- |
| Valid reviewed candidate, full evidence | Only independent merge actor can merge; exact tested tree and parent |
| Worker attempts protected push/merge, even with valid check | Rejected, branch unchanged |
| Worker creates same-name status/check, wrong App | Rejected by provider source pinning |
| No trusted check or only HEAD check | No controller merge; demonstrate provider fallback behavior and sole-actor restriction |
| Neutral/skipped or prior successful synthetic check | No controller merge; do not rely on GitHub treating these as failures |
| New HEAD or changed base between read and merge | Reject or serialize movement; no unverified tree |
| Withdraw review, expire request, rotate key/contract | No controller merge; revoked check observed; worker still cannot merge |
| Reuse check on second PR or same SHA with new request | Reject |
| Concurrent merge, authority update and revocation | Serialize or fail closed |
| Ambiguous network write / process crash / stale lock | Stop actor, reconcile exact provider state and durable ledger before retry |
| Missing required gate or unsupported transition | No evidence, no merge |

Only mark VERIFY-016d complete after all cases run on actual GitHub
and exact positive merged tree verified, with independent review.
A blocked test is not a pass. If configuration is unsupported or the
plan cannot enforce sole-actor writes, stop deployment and record the
failure. Do not change mach-stack/main protection until this is done
and separately authorized. Clean up the disposable installation and
repository via the configuration owner after preserving redacted proof.

References:
- https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches
- https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks
- https://docs.github.com/en/rest/checks/runs?apiVersion=2022-11-28
- https://docs.github.com/en/rest/pulls/pulls?apiVersion=2022-11-28#merge-a-pull-request
