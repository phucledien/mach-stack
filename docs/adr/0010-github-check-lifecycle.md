# ADR 0010 — Check lifecycle and disposable deployment proof

Status: proposed in P4d2b1.

Keep the GitHub check transport and durable authority ledger boundaries.
No new imports outside existing native allowlists, no workflow, protection,
verification or dependency change. A repository-scoped exclusive local
lock serializes publication and revocation on a single trusted Linux
authority host. A durable immutable claim keyed by repository ID and
synthetic merge SHA is written before provider creation; never recycle it,
even after failed or uncertain writes. Refuse existing same-name check runs
or commit statuses on HEAD and synthetic merge SHA, regardless of source
or conclusion. Fail closed on incomplete inventory.

Revoke through the independently stored claim, not a caller-provided
check ID. Resolve the exact GitHub App, name, commit and external request
binding. Set completed/failure, re-read inventory, and report only observed
revocation, never merge prevention. No automatic retry of uncertain writes.
Local serialization and immutable claims do not create a provider-side
transaction. Operators must reconcile crashes, delayed writes, and stale
locks; no distributed or production guarantee.

GitHub merge API's expected HEAD is not base compare-and-swap. Required
checks are commit-scoped and may fall back to HEAD; neutral/skipped can
satisfy provider checks. For live enforcement choose a disposable
organization repository with an exclusive, independently controlled
merge actor and no worker/admin bypass. Verify actual branch restrictions,
credential scopes, stale-check rejection, provider behavior and all gates.
Do not ship an automatic merge or activate main until that proof exists.
