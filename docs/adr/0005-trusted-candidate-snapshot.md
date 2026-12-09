# ADR 0005 — Trusted candidate snapshot native boundary

Status: proposed for review in P4b1.
Date: 2026-12-09

## Decision

Keep Git and filesystem materialization in a dedicated Verify native adapter,
not in the pure ownership or policy domain. Allow only node:child_process
(fixed literal Git argv and explicit environment), node:crypto (blob identity),
node:fs (private workspace materialization and cleanup), node:path (absolute
paths). Add one exact native import declaration; do not broaden role rules,
cross-package imports or existing gate semantics.

The authority supplies a trusted absolute Git binary, independently managed
bare object repository and private workspace parent. Candidate trees are data:
read committed objects directly, not a checkout, archive, submodule, or
candidate-provided script. Stage only after P4a authorization. Validate the
entire tree, bound resource use, verify blob identities and reject special
entries. No authority credentials or verifier code are copied into the
workspace. The caller owns workspace lifetime.

## Consequences

This is a new reviewed native boundary, not proof of sandbox isolation.
A subsequent isolated runner must consume the snapshot without granting
candidate processes authority or access to the trusted repository, and must
bind results to the independently derived gate plan. Keep public/local
verification behavior and existing CI unchanged.
