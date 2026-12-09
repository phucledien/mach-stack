# Protected file ownership and change authorization (P4a)

Status: verified and merged; see P4a evidence in ROADMAP.md. VERIFY-013.

## Trust boundary

An independently controlled verifier supplies the project identity, immutable
ownership policy revision, full base/head commit IDs and owner approvals.
A candidate can propose changes, never approve itself. Do not load policy
or approvals from the candidate worktree or treat an agent-authored JSON
file as evidence of owner identity. P4a neither authenticates owners nor
configures merge protection; the independent transport, verifier isolation,
trusted Git execution and merge enforcement are subsequent P4 slices.

## Contract

The pure Verify public API `authorizeProtectedChanges(policy, base, head,
rawDiff, approvals)` accepts JSON-derived policy and approvals plus a complete,
independently observed Git raw NUL-delimited committed diff. The Node facade
`checkProtectedChanges(root, policy, base, head, approvals)` reads exact
pinned commit objects, disables rename detection, external diff and textconv,
and never selects gates or reads candidate policy. It requires a trusted Git
binary, process environment, repository/object database and complete diff.
No worker checkout, arbitrary Git config or execution isolation guarantee.

Policy v1 is an exact object with version (1), project (lowercase identity,
optionally namespaced), revision (full immutable lowercase Git object ID or
SHA-256 content identity assigned by the independent authority), and 1–256
rules. Each rule has path, kind (file or tree), and owner (same identity
syntax). File covers an exact path; tree covers itself and descendants. Both
cover ancestor entries that could shadow a protected path. Case-insensitive
matching is conservative across platforms. All matching owners are required;
a more specific rule cannot override a broader one. Duplicate identical
rules are invalid. Unmatched regular files are unrestricted by this check,
not exempt from existing verification. The independent authority must review
complete coverage of verifier, workflow, scripts, test inputs, requirements,
policy and executable dependencies; this API does not discover them.

A v1 approval contains exactly version, project, policyRevision, base, head,
owner and paths (the exact set of changed paths assigned to that owner).
All identifiers must match the independent context. One record per owner;
missing owners produce denied, stale/extra/duplicate/incorrect records
throw. A new commit, changed policy revision or project invalidates approvals.
The authority MUST assign a new immutable revision for every policy change
and attest only reviewed commits. The record is not a signature and grants
no permission to skip gates or merge. Approval of a candidate that proposes
policy changes does not make those changes active.

The result contains project, policyRevision, base, head, status, every
observed change with before/after full Git object IDs and file modes, matching
owners, and missingOwners. Deterministic sorting and immutable result.
Invalid inputs or observation failure are non-passing, never a fallback.
Regular file additions, deletions and content/mode changes are supported;
renames are delete/add endpoints. Paths use bounded portable ASCII segments,
including dotfiles; traversal, reserved names, duplicate/case-aliased
changed paths, symlinks, gitlinks and nonregular changed entries fail closed.
Diff is bounded to 1 MiB and 2048 changes. Git adapter rejects abbreviated
refs and noncommit IDs. Unchanged symlinks, filesystem execution semantics,
uncommitted changes and untracked files are outside this committed-diff
contract; P4 independent verification must check the executed tree and
environment separately. No partial history or skipped observation is valid.

## P5 compatibility

Owner IDs are data, e.g. acme/temporal; no built-in-only registry or executable
imports. A local/community capability can propose additional protected
paths/owners and gate inputs, but cannot change the active policy itself.
CAP-003/005/006 must bind the package digest, dependency closure, selected
versions, ownership/policy/gate transition and candidate revision using
independent authority. Existing rules remain authoritative until authorized
transition and independent verification succeed; ordinary additions may
not remove ownership or obligations. This slice does not implement
registration, policy transitions, content acquisition or capability hooks.

## Acceptance

Existing full CI remains mandatory. Pure tests cover exact owner approvals,
additions/deletions/mode changes, overlapping and namespaced owners,
stale/extra/missing approvals, malformed changes and unsafe paths.
Real temporary Git fixtures exercise committed observations, both rename
endpoints and special entry rejection. Example self policy is deliberately
a reviewable seed, not installed enforcement or proof of complete coverage.
