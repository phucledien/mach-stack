# P4d2c.4 — HEAD-bound adversarial verification matrix

Status: verified and merged (PR #71); live acceptance pending. Part of VERIFY-016d, approved ADR 0012.
No provider activation or migration. Preserve every existing test/gate.
Separate three kinds of evidence: mocked provider, real local Linux/Git/
Docker execution, and actual GitHub enforcement. Only the first two are
in scope for this slice. Never count a rejected SDK call as provider denial.

| Risk / invariant | Automated evidence | Live acceptance still required |
| --- | --- | --- |
| Full required gate plan, isolated success only | trusted-evidence.test.mjs, docker.test.mjs real P4c-to-v2 positive/negative, signed missing/substituted gate controls in github-head-bound.test.mjs | Fresh real candidate and independent authority |
| Exact repo/PR/base/ref/HEAD/tree and ordered parents | merge-eligibility.test.mjs, github-head-bound.test.mjs cross-PR/ref after publication and revision drift | Actual provider observations |
| Stable HEAD signal, synthetic SHA refresh only for identical context | publication and merge fixtures with old/current history, regeneration between windows and instability within window | Provider selection and successful exact merge |
| Wrong App/duplicate/legacy status, neutral/skipped, missing native CI | provider fixtures including truncated/paginated/duplicate/wrong-SHA inventory | Non-admin worker spoof, actual source-pinned rejection |
| Review, protection, key/contract rotation, expiry | provider and ledger fixtures, re-read reviews within each observation, signed rotated context, expiry after attempt marker | Actual withdrawal/rotation/expiry and stale-check denial |
| No downgrade or reuse across PRs | separate v2 ledger, permanent HEAD reservation, cross-PR/ref and v1 API rejection after v2 publish | Actual same-name/source and cross-PR behavior |
| Durable one-use claim, uncertain publication/revocation | existing fixture controls, missing/unsafe records and stale locks | Actual claimed check revocation and provider reconciliation |
| Concurrent merge/publication/revocation, crash/restart | existing lock fixtures plus actual SIGKILL of child at mocked PUT dispatch; permanent attempt and stale lock retained | Exclusive non-admin worker rejection even with valid check; operational authority freeze |
| Exact parent/tree/tip, no retry after rejection/lost response | existing controller fixtures, permanent repository-wide spent marker | Actual authorized merge, exact merged Git objects |
| Unsupported transition/missing gate | trusted-evidence, contract and Docker fixtures | Actual protected candidate controls |

## Added hardening

V2 now re-reads independent exact-HEAD review quorum immediately before
returning the normalized provider observation. A review may change while
PR identity and settings stay unchanged. This is an extra denial check,
not a claim that repeated reads eliminate provider-side races. Existing v1
observation and mutation paths are unchanged.

The child-process crash test uses a fixed mocked transport in a separate
Node process, terminates the process with SIGKILL at the mock merge
dispatch and checks durable records from the parent. It proves the local
crash barrier, not whether GitHub received or committed a network write.
Do not remove stale locks or rearm spent ledgers; reconcile externally.
The Docker test executes existing required gates and verifies real signed
P4c evidence against a fresh v2 challenge with a trusted observation
fixture. It is not a live GitHub integration test.

## Run and evidence

Existing mandatory commands remain unchanged:
- bun run verify (includes all verification/verify/*.test.mjs)
- Existing Node 22 real Docker fixture and generated TS/Go parity jobs
- Node 24 and native Go proof

Actual CI: [48962147876](https://github.com/phucledien/mach-stack/actions/runs/48962147876) passed all three jobs, including real Docker and generated parity. Tested HEAD `f25d1dab869e394a0feee22b39a836446dd64d68`, merged `29c2b933e2f5d6529d0a4673205221526549692d`, exact tree `7daef43616ba514de605e86ebaf309b18dad7291`. CI evidence, not a separate local full-run claim. P4d2c.5 must satisfy the entire
[actual live proof matrix](github-disposable-proof.md) in a fresh
disposable sandbox with independent non-admin worker and separate merger
actor, separately approved activation; see [deployment plan](head-bound-live-deployment-plan.md). External authority/configuration
freeze and credential custody remain prerequisites; no atomic base CAS,
distributed lock or rollback-resistant storage claim.
