# P4d2c.5b6 — Dedicated negative sandbox preparation

Status: source fixture and authority provisioning proposal only. VERIFY-016d remains open. No live targets, permission changes, credential minting, check creation, candidate PRs, denial attempts, or production activation authorized.

## Prior evidence and isolation

PR #86 tested HEAD 992df11059fec455ba22f06b1bc5166677102dc5, CI 49103860606 completed success (3/3; Node 22 real Docker and generated TS/Go parity passed), squash 68270cec7c05640a3b3b07e51b4ba238cdab36ee, exact tested/synthetic tree 89a78f29bee27021ed935edd28f0f555a174bb8f, sole parent 8ee243114534a6a83f8e275c0f88a68634f598dd. Positive repository ID 1493816260 remains protected at 7595f6a6edf6386ead2357f822313f6735e04f75. Preserve that repository, original authority directory, key and spent ledger/audit unchanged. Preserve v1 repository ID 1492922059. Neither may be targeted for a further experiment. Public source objects are read-only references, not reusable authority or evidence.

## Proposed repository allocation

| Case | Repository | Intended discrimination |
| --- | --- | --- |
| missing-check | fomodoro/mach-sandbox-v2-missing-check | Correct candidate, ordinary CI/review pass, no trusted check |
| source-spoof | fomodoro/mach-sandbox-v2-source-spoof | Same correct candidate, ordinary CI/review pass, wrong-source same-name check; no genuine trusted success |

Both repository GET requests returned 404 at preparation. Creation/access is not established. Owner creates separate public, non-archived organization-owned repositories with main and initial README only; no collaborator or App permission changes in this slice. Observe immutable IDs, default branch, initial tree, rulesets, protection, existing checks and PR inventory. Stop on unexpected state. Repository creation not available through current connector. No repository IDs invented.

## Exact source fixture

Read-only GitHub recursive tree observations (not truncated) for original baseline and actual positive squash tree. All 12 paths mode 100644. Baseline tree 754d05b32882e86637fa3d406d408f74c3d73604; candidate tree dd5bf08867f65b366f9457bfcf329aa113ff74fd. Reconstruct from exact blobs, not from floating main.

| Path | Baseline blob | Candidate blob |
| --- | --- | --- |
| .github/workflows/verify.yml | 871fad588a40d2055ef3a448b728c8e714ac49d9 | 871fad588a40d2055ef3a448b728c8e714ac49d9 |
| .gitignore | 9c3d3d14f936f952846085c0aa9247e7ee465456 | 9c3d3d14f936f952846085c0aa9247e7ee465456 |
| README.md | 72a5a44a715d482e6c82ec5fb9dd36f48faad877 | 72a5a44a715d482e6c82ec5fb9dd36f48faad877 |
| cmd/server/main.go | a327a70921e6b10d120f19dc28712f883befe8ec | a327a70921e6b10d120f19dc28712f883befe8ec |
| go.mod | b07b246e6120c746184363d21ae33e6870b97f02 | b07b246e6120c746184363d21ae33e6870b97f02 |
| internal/app/http.go | 5d91771f5da4b4111d5bad056a9daa12fb93b66e | 5d91771f5da4b4111d5bad056a9daa12fb93b66e |
| internal/app/http_test.go | f141b5577394e1bb7e6b7c541c8c903490dbd392 | f141b5577394e1bb7e6b7c541c8c903490dbd392 |
| internal/domain/quote.go | a7fd6d7a012c3a99c9173704edb7622e0529a925 | 6840b514da773a14758154d31c62fe034eb36c19 |
| internal/infrastructure/catalog.go | 8ffa4931335f4c7f09e9cb63953f689d1f754d82 | 8ffa4931335f4c7f09e9cb63953f689d1f754d82 |
| mach.architect.json | cab19a2df5a2afe7699b21a45e41fa0a23fc3432 | cab19a2df5a2afe7699b21a45e41fa0a23fc3432 |
| mach.gates.json | 1d0bf5833f0928ed6c8161d362993ee4c1403ed8 | 1d0bf5833f0928ed6c8161d362993ee4c1403ed8 |
| specs/quote.md | 4194a6226c1ed4ed9b9fa518edf85ab9f077e6d5 | 4194a6226c1ed4ed9b9fa518edf85ab9f077e6d5 |

Source provenance: original base b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5 and squash 7595f6a6edf6386ead2357f822313f6735e04f75 in the spent positive repository; read only. Only candidate delta in internal/domain/quote.go:

```diff
-	return quantity * unitCents, nil
+	total := quantity * unitCents
+	return total, nil
```

Semantics unchanged; tests and workflow unchanged. Native Go build/test are expected to pass, not yet executed in either new repository. The workflow Verify has one verify job, push/pull_request events, contents read, pinned checkout/setup-go majors as existing fixture, GOTOOLCHAIN local, GOWORK off, GOPROXY off, CGO disabled. Do not change fixture or CI to obtain a passing result.

After owner review of new identities: seed exact baseline on the new initial main only while unprotected and with no candidates; independently observe exact baseline tree and parent. Distinct repository-specific commit identities (not positive commit reuse). If source bootstrap is needed, prepare a separate throwaway revision/branch with baseline tree, no candidate PR. No candidate publication before independent protection verification. Later candidate has a single parent (its own baseline), exact positive tree, and independent exact-HEAD review. Pin all known synthetic SHAs (ordered parents [base, head], exact tree). Re-review if synthetic changes; never assume missing history.

## Authority provisioning (separate approval required)

Prefer separate verifier and merger Apps and selected-repository installations per case, rather than broadening the spent positive installations. Reader credential per case, read-only Administration, Contents, Pull requests, Commit statuses, Metadata (and any additional read capability actually required, independently reviewed); verifier Checks write + Metadata read; merger Contents write + Pull requests read + Metadata read; no Administration write or bypass. Source-spoof additionally needs separate nontrusted test App, Checks write and Metadata read only, installed solely on its disposable repository. No identity or permission granted by this document. Exact App/installation IDs, repo selection, permissions and token scopes must be observed. Independent reviewer has exact write role, not author or admin; owner separate. Human-worker denial remains separately required.

Use isolated authority directories named mach-sandbox-v2-missing-check-authority and mach-sandbox-v2-source-spoof-authority, each private audit, empty dedicated ledger, independent credentials and reviewed runner pin. No copied positive credentials or private evidence key. No new signing key needed for these denial-only cases unless later design explicitly requires one. Keep secrets out of repository and chat. Provision separate owner-controlled nonpassing bootstrap check on throwaway SHA only if needed to pin genuine source; no success on a candidate, no bootstrap or protection change now.

Expected protection after separate authorization: strict required check set verify (GitHub Actions App 15368) and mach/trusted-evidence-head-v2 (case's genuine verifier App), one independent review, protected main, no bypass actors, direct push restricted to exact merger App (subject to all PR and required checks), no force push/deletion, no auto-merge, squash enabled. Verify full exact provider policy via read-only observation, pin canonical digest. If provider requires bootstrap check to select source, use separately reviewed nonpassing bootstrap only. Inherited rulesets or unexpected bypasses block. Do not weaken protection or use admin bypass. No protection mutation in this PR.

## Existing runner gaps before live approval

scripts/sandbox-v2-negative-probe.ts already validates exact repo/PR/head/tree/parents, protected baseline, canonical protection digest, independent review, exact ordinary CI and complete known synthetic/check/status inventories. It expects absent trusted signal for missing-check, exactly one reviewed wrong-source success on candidate HEAD for source-spoof, and no genuine trusted signal. It records a one-shot external audit marker and checks unchanged provider state after a denial. It does not create a spoof check. A raw denial probe is not a fallback merge or evidence of precise rejection reason.

Current scripts/sandbox-v2-setup.ts withApp and jwtFor use global setupApps App/installation IDs, even when a negative scope is passed; negative protection/inventory checks also depend on those global IDs. Therefore new per-case Apps cannot be used safely without a separately reviewed implementation. Refactor only dedicated negative authority selection to immutable exact case-scoped App identities/permissions; preserve positive behavior and pins. Validate scope and actor separation, no cross-case or positive credential reuse; retain token cleanup. Add read-only negative preflight and independently reviewed exact-case local approval receipt before permanent attempt/mint, analogous to positive staging; current negative runner has an allowlist but no such separate receipt gate. Test missing/wrong receipt, cross-case scope, wrong IDs, stale provider state, unexpected success/transport uncertainty, one-shot attempt, token cleanup, and no fallback. Keep approvedV2NegativeProbes empty until reviewed concrete pins and implementation. No live execution from this document.

## Staged review sequence

1. Owner creates repositories; independent read-only identity observation; approve exact source-only seeding.
2. Seed baseline/throwaway objects, verify exact trees; review per-case App design and credentials; independently approve provisioning and protection configuration as separate operations.
3. Verify protection snapshot and exact actors. Prepare candidate PRs only then; ordinary CI and exact HEAD review. Independently observe all check/status inventories. For wrong-source, a separate review/approval of the isolated test signal and identity is required before any check creation; do not publish a genuine trusted success. Missing-check stays absent.
4. Review implementation, exact case pins/CI/tree, read-only preflight, and explicit one-shot receipt. Only a later separately authorized denial experiment may attempt the expected-HEAD merge via the non-bypassing merger; record before/after state, HTTP denial and token cleanup. If unexpected mutation/ambiguous response occurs stop and reconcile, never retry. Preserve audit/ledger. No production activation.

Success criterion for each: all other prerequisites observed, targeted check condition observed, actual provider rejects attempted merge, branch tip unchanged, PR remains open, tokens revoked. A denial by itself cannot identify the provider's precise reason; do not mark case pass based on mocks or CI. Remaining human-worker, stale/replay/revocation, concurrency and fault cases remain open.
