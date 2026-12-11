# GitHub source-pinned check publication (P4d2a)

Status: verified and merged for REST fixture scope; see ROADMAP.md. VERIFY-016b.
See [ADR 0009](../docs/adr/0009-github-check-boundary.md),
[VERIFY-016a](merge-eligibility.md) and [VERIFY-015](trusted-evidence.md).

This is an opt-in independent controller adapter for GitHub.com REST,
not live production enforcement. Do not expose to candidate code.
The controller supplies the private durable ledger, exact MergeTarget,
independently selected dedicated GitHub App ID, trusted numeric human
reviewer IDs, minimum reviews (1–6), separate read/check-write credentials,
and an independent current authority loader (expected P4c context and
pinned current public key). Only evidence is untrusted candidate data.
Never discover authority or credentials from the repository.

Read token needs repository metadata, pull requests, contents and
administration read access for the protected branch. Write credential
must be an installation token for the dedicated App with Checks write
and no administration or contents write. Neither credential goes into
the candidate container. GitHub.com origin fixed, no redirects, bounded
2 MiB responses, 15-second per-request deadline, no automatic retries or
pagination fallback. Same-repository SHA-1 PRs and classic branch protection
only. Read failure, inaccessible protection, unknown state or incomplete
review page is nonpassing.

Preflight requires strict up-to-date status checks, exactly one
mach/trusted-evidence-v1 check definition pinned to the expected App ID,
admin enforcement, no force pushes or deletion, required PR review,
stale review dismissal and last-push approval, no review bypass or
dismissal allowance. It does not mutate settings or replace existing
required checks. GitHub checks and branch protection are documented at
https://docs.github.com/en/rest/checks/runs and
https://docs.github.com/en/rest/branches/branch-protection .

Read PR, current base ref, full head and synthetic merge commit objects,
review list and repeat PR/ref/protection reads. Require exact repository
ID/name, PR/base ref, current base/head, non-draft mergeable open state,
synthetic merge tree equal head tree and parents [base, head].
Independent review requires approved exact HEAD from trusted non-author
human IDs; latest decision per reviewer, no outstanding trusted change
request. Comment-only reviews do not replace decisions. Provider review
requirements may be stricter and remain enforced separately.

Publication directly consumes a registered request using VERIFY-016a.
It never accepts a bearer eligibility object. Refresh authority and
observation before creating a nonpassing in-progress check and again
before marking success. Check response must match exact synthetic merge
SHA (never HEAD), fixed name, request/context external ID, App ID, status,
conclusion and check identity. Expiry and clock checked before each
publication step. Any failure or uncertain write burns the consumed request;
do not automatically retry. A successful response records publication
at observation only, not a later merge or an atomic authorization.
An in-progress check may remain after interruption; reconcile with
trusted controller before a new attempt.

## Deployment blocker / P4d2b

GitHub checks are commit-scoped and provider behavior may fall back to
HEAD if a test merge commit has no status; strict up-to-date policy alone
does not establish PR-specific freshness or revocation. See
https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks .
A prior successful check can persist across authority changes. App
credentials, branch settings and controller state are trusted prerequisites.
Do not enable protected unattended merge until a disposable-repository
proof establishes source pinning, current merge tree, check reuse/head
fallback rejection, timely revocation/freshness, no worker bypass and
race-safe merge-time enforcement. A real provider merge, configuration,
revocation and reconciliation mechanism remain P4d2b; this slice does not
call merge or change production settings. Same-SHA publication is not a
single-use merge authorization. P5 transitions remain unsupported.

Acceptance: bounded REST fixtures including exact success, source mismatch,
unsafe protection, stale PR/base/merge tree, missing reviews, wrong app,
authority change, expiration/replay, ambiguous provider response and
no success mutation after validation failure. Existing full CI unchanged.
