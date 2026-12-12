# Disposable GitHub enforcement proof — VERIFY-016d (pending)

## Status and boundary

Partial live preflight evidence (operator outputs and independently observed
GitHub reads; not merge enforcement evidence):
- fomodoro/mach-sandbox, immutable ID 1492922059, public organization repo,
  baseline 68792e0b69b3e4888ee81b021058172b74cb4a2f.
- Dedicated check App 6170607 / installation 191740991. Operator token
  preflight reports checks write and metadata read restricted to sandbox.
  Independently observed bootstrap check 150152252024, conclusion failure
  (intentional identity probe), commit ba44bf9ddb777839c5685e47fc4a93078baec123.
- Separate merger App 6170959 / installation 191749604. Operator
  preflight reports contents write, pull_requests read, metadata read,
  restricted to sandbox and temporary token revoked. No merge attempted.
- Reader preflight reports 200 on branch, pulls and statuses; full
  protection configuration provided by operator reports strict checks,
  admin enforcement, sole merger App restriction, no user/team entries,
  stale review dismissal, last-push approval, no force push/deletion.
  Independently observed branch protected=true, required verify/App 15368
  and mach/trusted-evidence-v1/App 6170607. Detailed protection still
  inaccessible to coding connector (403); authority reader must recheck.
- [Valid PR #1](https://github.com/fomodoro/mach-sandbox/pull/1), head
  d684619b9c7379fb71fb0560d6d61c29330f0372, [CI 48836678695](https://github.com/fomodoro/mach-sandbox/actions/runs/48836678695) success.
- [Invalid PR #2](https://github.com/fomodoro/mach-sandbox/pull/2), head
  d68c2666d787327ce842b92f4108e3038cf9cbb9, [CI 48836709193](https://github.com/fomodoro/mach-sandbox/actions/runs/48836709193) failure.
  Both open; independently observed human reviewer hnat1504 (ID 46081290),
  distinct from author phucledien (14150687), APPROVED exact PR #1 HEAD.
  No trusted candidate evidence yet.
- Connector has user-level admin access to this sandbox; do NOT treat
  it as a least-privilege worker identity for the live sole-actor proof.
  Operator must establish non-admin worker access and freeze settings
  and credentials during the controller attempt. No secret values stored.

Operator-reported verification-only runs on InstaBox at verifier revision
0c338df2bb17bec38f7c6408f70bce0ac1a577c9 produced both expected isolated
controls (invalid build 0/test 1/no evidence; valid build 0/test 0/in-memory
signed evidence). Both stopped at final installation-token revocation
with fetch failed, exit 1. PR #65 merged transport/cleanup fix; operator
reported verify-only exit 0 with confirmed token revocation and both
expected isolated controls.

First exercise at 82d8b17 returned HTTP 405 with unchanged main and open
PR #1 (operator report and independently reconciled provider state).
No check publication or authorized merge attempted; the precise denial
reason is not proven. GitHub regenerated the synthetic merge SHA from
c25cab12f098d33c236f45be27c1b2a08b9d0dae to
3d3f5597a2f53b0e72d05b0910c871dfa5b1ac5d, same verified tree and ordered
parents. No trusted checks or statuses were independently observed on
HEAD or either synthetic SHA. Exact old ledger has three files only,
per operator report. PR #66 recovery merged; operator reports fresh
request eb1b1952… and successful check publication 150576349928, then
HTTP 405 on authorized merge (exit 1). Independent GitHub reads confirm
App 6170607 success on 3d3f559…, current synthetic dd1e2f1… has identical
parents/tree and no checks, exact review and baseline unchanged, PR open.
Specific denial reason remains unproven. PR #67 verified exact-claim
reconciliation; operator at 4596ef4 reports check 150576349928 revoked,
base unchanged, PR #1 open/unmerged, no merge attempted, temporary token
revoked and exit 0. Independent GitHub read confirms completed/failure,
App 6170607, exact check SHA and external ID, required v1 source pin
unchanged and base unchanged. Preserve old ledger. No live authorized
protected merge, non-admin worker rejection or full race-safety proof yet.
HEAD-bound design approved by project owner on 2026-12-12 in
[ADR 0012](adr/0012-head-bound-provider-signal.md), not activated. Do not enable protected unattended production merges.
No mach-stack/main settings were changed.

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
- Read-only authority credential: contents, PRs, commit statuses and administration read, restricted to
  disposable repo. Read Checks using the separate check App token.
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

## Operator execution

See [sandbox operator protocol](github-sandbox-operator.md) for the pinned
Linux runner, credential setup and positive/negative experiments.
The controller implementation is verified by PR #60 CI; the pinned operator
runner provides isolated positive/negative controls and a missing-trusted-check
provider probe before the authorized merge. Its live proof
remains pending. No general production deployment is authorized.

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

## V2 fixture coverage (not live proof)

See [P4d2c.4 adversarial evidence matrix](head-bound-adversarial-evidence.md).
The approved v2 implementation and its tests do not supersede this live
acceptance matrix. No v2 provider writes or protection migration yet.

## P4d2c.5 preparation (not activated)

PR #71 verified local adversarial fixtures and real Docker authorization
controls. See the [fresh sandbox deployment plan](head-bound-live-deployment-plan.md)
for proposed execution order, independent identity and approval boundaries,
per-case evidence and one-shot ledger constraints. This does not replace
or relax any live acceptance row above. Distinguish controller rejection
from actual provider rejection; for context that GitHub cannot bind, prove
controller refusal and worker denial, then revoke the exact check before
any separately approved non-bypassing merger denial probe. Do not probe
an authorized merger with stale successful evidence. No live v2 result yet.
