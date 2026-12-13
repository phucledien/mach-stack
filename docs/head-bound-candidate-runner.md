# P4d2c.5b3a — Inactive candidate runner

VERIFY-016d; incremental operator composition, not live proof. PR #76
merged 98006867fe4a9d8996b559b4a884410a9adcc809, exact tree
55a9a3bf93d6a5a5e2e97e61b0b3231a267cd29a, CI 49077971311 3/3.
Reviewer hnat1504 effective write independently observed. Fresh
reviewer immutable ID and privileged actor inventory still pending.
No changes to sandbox protection, v1, required gates or ledger.

## Read-only authority inspection

After review and CI of this runner, a separate operator-approved
inspect-authority command can read the fixed positive sandbox using the
existing read-only PAT. It checks repository identity, fixed GraphQL
settings, no inherited rulesets, full canonical protection digest
21017494bb15ab951fa1249ce8d69c187c06fcce7d911b02a0e94dc41b3a8ded,
current protected base/tree, exact reviewer effective write and immutable
ID, bounded collaborator inventory, and reobserves protection/base.
The inventory is not proof that administrators cannot alter the repository;
review owner/admin/Maintain custody and membership independently. The
connector lacks full PAT scope and collaborator inventory access.
Do not rerun spent credential/bootstrap stages or recreate their records.

## Candidate composition

The fixed positive sandbox is the only repository in this shell.
approvedV2Candidates is empty. All candidate stage invocations reject
before IO; no runtime flag, candidate JSON or local approval file can add
a target. A subsequent separate reviewed config must bind actual PR ID,
author ID, reviewer ID, fresh exact HEAD/tree, image, evidence-key
fingerprint, TTL and stage-specific capability allowlist. Independently
pin the actual clean merged runner revision/tree in the existing private
verifier-revision and verifier-tree files; never self-reference a commit
from its own source. Registration audit binds both pins; publication
requires the same revision/tree. A compiled capability is not consent to
run a stage: the trusted operator must obtain explicit stage-specific
approval before invocation. No candidate-selected runtime approval.

Local contract uses the exact seed baseline, fresh single-parent
candidate and complete quote-only blob inventory, protected inputs,
independent requiredVerificationPlan and exact pinned image. Preflight
uses real provider reads and scoped verifier token, revoked on exit.
Verify registers HEAD once before isolated execution, stores independent
expected context and evidence separately from the v2 ledger; only actual
required Go gates can issue evidence. Negative controls must pass build
and fail test, with no evidence. Positive-control evidence cannot publish.
Publication reconstructs expected context from pinned local contract/key
and registered request, reobserves authority and calls existing v2
publication; no merger token. Revocation is separately authorized and
matches core durable claim, even after expiry/key change.
Attempt records are permanent, distinct from authorization ledger.
No automatic continuation or retry.

Merge is deliberately hard-disabled in this increment; do not claim
P4d2c.5b3 complete. Implement the reviewed worker protected-push/merge
denial and distinct case probe harness, validate publication/denial
proofs, then wire only the existing v2 one-shot merge controller behind
separate exact approval. Other mandatory VERIFY-016d cases require their
own reviewed repository identities. No raw merge fallback or production
activation. No live command executed by this PR.
