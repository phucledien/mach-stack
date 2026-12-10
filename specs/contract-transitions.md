# Engineering contract transitions — P4 integration / P5 design

Status: proposed design, not an implemented transition engine.

## Scope

A contract consists of independently reviewed effective ownership, policy,
requirements, acceptance inputs, full gate definitions, capability content
and closure, and execution requirements. The authority records canonical
contract identities with versioned digest algorithms. Git history alone
does not establish authority. A worker can propose a contract change and
implementation in one PR or separate PRs, but cannot activate the contract.

## P4c minimum evidence boundary

Design the next evidence schema to bind project, base and candidate commit
and tree, verifier revision/identity, execution image/profile and full gate
plan, approval identities, active contract digest and target contract digest.
Reserve an explicit transition identity (null for ordinary verification)
and bind its exact authorized transition digest when supported. P4c must
independently derive the expected active and target identities and gate plan;
never trust candidate-provided digests or a candidate-written receipt.
Until the transition resolver and dual verification exist, accept only
active == target and null transition; reject all unsupported transition
requests. This preserves P4a's exact candidate-bound owner approval,
including after retries. No change to existing local receipt v1 is implied.

## P4d minimum merge boundary

A trusted merge decision must check current base, candidate HEAD and
tested merge tree, active contract identity, target identity, transition
identity (if supported), verifier identity, complete verification evidence
and authorization from outside worker control. Changed inputs invalidate
eligibility. Until transition support is implemented, non-null transitions
or differing contract identities are ineligible. Do not infer authorization
from a PR label or arbitrary status name.

For P5 activation, require a reviewed transition from the current active
contract to the exact target, and compare-and-swap against the active
identity; activate only after the authorized verified tree is merged.
Cross-system merge and activation are not assumed atomic: on partial
failure block further protected merges and reconcile from verified history.
Retain both contracts and evidence for audit. Failed or stale transitions
leave the old active contract authoritative.

## P5 — CONTRACT-001: semantic contract diff

Parse and normalize bounded versioned data; compare effective dependency
constraints, required observations, gate identities and complete definitions,
ownership coverage and capability closure. Classify equivalent, strengthening,
weakening, mixed or unknown, with per-obligation reasons. Reordering is
equivalent only for order-insensitive semantics. Added required gates can
strengthen a contract; deleted gates or expanded allowed behavior weaken it.
Gate command replacement, changed test code, free-text requirements and
unproven equivalence are unknown or mixed, never automatically equivalent.
Use ARCH-013 non-weakening semantics where available. An optional LLM
explanation is advisory, not authority.

## P5 — CONTRACT-002: reviewed transition lifecycle

Draft -> semantic diff + review -> authorized exact-content transition ->
candidate verification -> merge -> activation. Contract review may be
reused across implementation-only retries only when active and target
digests, exact protected artifact bytes, dependency closure, approved
transition and base preconditions are unchanged. Candidate-bound merge
approval and evidence must still be refreshed; do not relax VERIFY-013.
Any removal or weakening requires distinct explicit authorization that
enumerates the exact retired obligations; unknown changes require review
and cannot waive obligations by default.

For ordinary additions, verify all existing obligations and all new
obligations against the same candidate using independently derived plans.
An approved retirement/replacement may remove only specifically authorized
obligations. If conflicting gate definitions share an ID, do not silently
override; distinguish old/new obligation identities in evidence and execute
each required version. Preserve active acceptance inputs independently
when proposed inputs change. A failed gate or missing infrastructure
blocks activation. No automatic migration execution or rollback of external
side effects is promised.

Acceptance: formatting-only equivalence; policy strengthening/weakening;
gate removal/replacement; unknown free-text and test changes; same-PR
and staged changes; approval reuse on implementation-only retry; changed
contract/base invalidation; old/new obligation failure; unauthorized
retirement; failed activation and concurrent transition rejection.
Capability add/upgrade/remove use this same lifecycle (CAP-003/004/005/006).
