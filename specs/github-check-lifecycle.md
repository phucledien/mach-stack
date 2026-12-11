# GitHub check lifecycle (P4d2b1)

Status: verified and merged for REST fixture scope; see ROADMAP.md. VERIFY-016c.
See [ADR 0010](../docs/adr/0010-github-check-lifecycle.md) and
[disposable deployment proof](../docs/github-disposable-proof.md).

Extend VERIFY-016b without changing isolation, gate plans or existing
repository settings. The authority supplies the same private durable
Linux ledger, independent context and separate credentials. Publication
and revocation use a repository-ID-scoped exclusive file lock, shared
by all controller processes using that same ledger. File and directory
fsync apply. The lock is removed on settled return/throw; crash residue
blocks further writes until an independent operator reconciles it.
Never delete the durable claim or consumed request. A single authority
host and no out-of-band publisher are prerequisites, not guarantees
against GitHub races or independently issued credentials.

Before publishing, inspect both HEAD and synthetic merge SHA via
check-runs filter=all and commit status inventory. Reject any same-name
check or status, regardless of app or conclusion. Reject incomplete
or oversized inventory, including 100 or more records. GitHub has
provider-side history bounds; the durable local record is also required.
After eligibility consumption and before POST, persist a write-once
claim keyed by repository ID and synthetic merge SHA, containing
exact target, app ID, head/merge identities and external request/context
ID. A failed attempt burns the claim. Reuse of the same merge SHA is
never allowed in this ledger, even with a new request, after revocation
or after GitHub deletes check history. Fresh candidate required.
Before success, require HEAD inventory empty for this name, exactly one
matching claimed merge check and no conflicting commit status. Refresh
the independent authority and current PR/protection again.

revokeGitHubTrustedCheck(directory, target, mergeCommit, tokens)
uses only the stored claim and independently trusted repository identity.
Read all same-name merge checks; require exactly one and exact app/name/
SHA/external ID, never an arbitrary check ID. Read the exact check,
update to completed/failure if not already failed, then re-read the
check and inventory to confirm. No neutral/skipped/stale conclusion.
A missing or ambiguous check, wrong source, unreadable inventory or
uncertain write is nonpassing. A lost creation response can be reconciled
if the exact claimed check becomes observable. A subsequent explicit
reconciliation re-reads state; no automatic retry. An observed revocation
does not establish that the PR has not already merged or that GitHub
will block every possible merge path.

The local lock is not a distributed lock or provider compare-and-swap.
A timeout may mean a provider write is still pending after local return.
Disable the merge actor on uncertainty and reconcile provider state;
do not treat a later observed failure as proof no delayed write exists.
Revocation scheduling and merge-time actor serialization with authority
changes are deployment obligations, not implemented here. No automatic
merge API, admin bypass or production activation.

Acceptance: original publication tests retained; prior HEAD/merge checks,
legacy status, same-SHA new request with missing history, exact revocation,
lost POST response, duplicate/wrong-source inventory, uncertain PATCH and
concurrent publication/revocation fail-closed fixtures. All existing CI.
Live deployment remains blocked until VERIFY-016d proof.
