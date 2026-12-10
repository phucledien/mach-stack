# ADR 0008 — Independent merge eligibility and durable request ledger

Status: proposed for review in P4d1.

Separate provider-independent decision logic and strict GitHub observation
validation from native signing-key identity, wall clock and durable request
storage. Use a dedicated native adapter with exact node:crypto, node:fs and
node:path import permissions; no changes to existing role/cross-import
rules, verifier execution, receipt formats or gates.

Register an exact authority context before evidence issuance. Bind the
request to immutable repository ID, repository name, PR number, base ref,
expected evidence payload digest and pinned public key. Expire requests
using trusted wall clock. A single trusted Linux controller host with an
authority-only local filesystem stores immutable registration and
consumption records with exclusive create and fsync of file and directory.
Never recycle a challenge or remove consumption records. Partial/corrupt
records are nonpassing, not a reason to overwrite. This is not distributed
storage or rollback-resistant hardware; backup restoration must fail closed.

Validate the complete signed P4c payload against independently supplied
current context and pinned active key, then acquire a fresh normalized
GitHub observation through a trusted read port. Require exact current
base/head/head tree/test merge tree and ordered merge parents, open
non-draft mergeable same-repository PR, independent review decision.
Consume atomically before returning point-in-time eligibility. No
provider write, publication, merge or long-lived bearer authorization.

GitHub merge API expected HEAD does not by itself bind the base/tree.
P4d2 must use independent provider checks/protection and a race-safe
merge mechanism (or refuse unsupported configuration), revalidate current
state, prevent check/source spoofing and reconcile outcomes. No worker
credentials or admin bypass; do not claim enforcement from an eligibility
record. Single-use is not proof that GitHub merged anything.
