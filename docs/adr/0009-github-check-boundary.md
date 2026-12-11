# ADR 0009 — GitHub check publication boundary

Status: proposed for review in P4d2a.

Use a dedicated Node adapter with fixed GitHub.com REST origin, explicit
read and check-write tokens, bounded responses, deadline, no redirects or
retries, and no candidate URL or configuration discovery. Pure parsing,
source-pinned protection and review predicates stay in domain. The sole
external import is node:crypto for key types and SHA-256 context digest checks. Existing role rules,
cross-package edges and gates remain unchanged.

Consume P4d1 eligibility in the publication call; never accept a bearer
eligibility object. Publish an in-progress check to the exact observed
synthetic merge commit, never the candidate HEAD. Verify the returned app
identity and check fields, re-read independent authority and current PR
state before updating it to success. On stale state or uncertainty do not
retry or claim publication; an in-progress check is nonpassing.

GitHub checks are commit-scoped, not an atomic PR merge transaction.
Source-pinned strict branch protection is a prerequisite, not sufficient
proof of safe deployment. Live disposable-repo validation, credential
separation, check revocation/freshness, same-SHA reuse, GitHub head fallback,
and merge-time races remain P4d2b. No automatic merge, settings mutation,
or claim of protected unattended merge in this slice. Keep production
activation blocked until deployment evidence exists.
