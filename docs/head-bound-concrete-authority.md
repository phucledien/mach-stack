# Concrete v2 authority review packet — VERIFY-016d

Preparation only. No live target approval or candidate creation.
PR #78 already merged and independently verified: 821fe1c1bb0b342a2691e8d959ec745dd235e3ad,
tree c13b794f167040e718c1a73e572e04a55c50247b, tested HEAD
e71dab574894957d6c8b117310ac57a5f54da63e, CI 49081009239 3/3.
Both compiled candidate/negative allowlists remain empty.

| Pin | Current evidence |
| --- | --- |
| Repository/ref | fomodoro/mach-sandbox-v2-positive, 1493816260, main |
| Baseline | b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5 |
| Baseline tree | 754d05b32882e86637fa3d406d408f74c3d73604 |
| Full protection digest | 21017494bb15ab951fa1249ce8d69c187c06fcce7d911b02a0e94dc41b3a8ded (reviewed operator snapshot; fresh read pending) |
| Required checks | verify / App 15368; mach/trusted-evidence-head-v2 / App 6170607 |
| Verifier, merger, worker App/install IDs | 6170607/191740991, 6170959/191749604, 6191018/192262859; prior scoped preflight |
| Reviewer | hnat1504, effective write independently confirmed; immutable ID fresh observation pending |
| Bootstrap | 150958757521, completed/failure on f5ec3d72cda1814c6578ff6b4c2b599d71be9f1d |
| Candidate pins | None; no PRs |
| Execution image / fresh evidence key | Pending independent local review |
| Privileged actor custody and human worker proof | Pending |
| Negative case allocation | Pending |

Independent connector observations: protected main and exact sources, zero
rulesets/PRs, squash allowed and auto-merge disabled via REST, old v1
baseline and protection unchanged. Connector cannot read complete protection
or collaborator inventory. Fixed GraphQL settings read still pending.

## Read-only operator inspection

Use trusted non-root Linux, existing separate authority directory and
reader PAT. No token mint, check creation, candidate or protected write.
Preserve historical PR #75 setup audit, never rerun credential-preflight
or bootstrap. Advance only current checkout/pin files for inspection;
historical evidence remains bound to its original revision.

```sh
(
  set -e
  umask 077
  AUTH="$HOME/mach-sandbox-v2-authority"
  cd "$HOME/mach-stack-v2-prep"
  test -z "$(git status --porcelain --untracked-files=all)"
  git fetch origin main
  git checkout --detach 821fe1c1bb0b342a2691e8d959ec745dd235e3ad
  test "$(git rev-parse HEAD^{tree})" = c13b794f167040e718c1a73e572e04a55c50247b
  bun install --frozen-lockfile
  test -z "$(git status --porcelain --untracked-files=all)"
  test -f "$AUTH/audit/credential-preflight.json"
  test -f "$AUTH/audit/bootstrap-proof.json"
  test -z "$(ls -A "$AUTH/ledger")"
  printf '%s\n' 821fe1c1bb0b342a2691e8d959ec745dd235e3ad > "$AUTH/verifier-revision"
  printf '%s\n' c13b794f167040e718c1a73e572e04a55c50247b > "$AUTH/verifier-tree"
  chmod 600 "$AUTH/verifier-revision" "$AUTH/verifier-tree"
  node scripts/sandbox-v2-operator.ts inspect-authority "$AUTH"
)
echo "Exit code: $?"
```

Return only redacted JSON and exit code. Inspector checks fixed GraphQL
merge settings, zero inherited/local rulesets, immutable reviewer identity
and effective nonprivileged write role, exact full canonical protection
digest, base/tree and bounded effective collaborator inventory, then
rechecks protection/base. It reports providerWrites:false and
liveStagesEnabled:false. This is not a complete proof of exclusive
administrator custody or PAT scope; separately review org/team grants
and privileged actors, no worker access to authority host, and provider
actual denial. On inspection failure diagnose read-only; do not weaken
checks, rotate digest blindly or repeat setup stages.

After successful inspection, independently review actor inventory,
prepare exact immutable image/key fingerprints and separately reviewed
fixture allocation. Keep all candidate allowlists empty until explicit
concrete authorization. App worker proof is not human collaborator proof.
All remaining VERIFY-016d cases mandatory; no live merge or activation.


## Operator evidence and control fixtures (2026-12-13)

Historical preparation above is retained. Operator-reported evidence, not
independently retrieved from the authority host:

- `inspect-authority` at PR #78 pinned runner exited 0; repository
  1493816260, base/tree and full protection digest match the table above.
  Policy v2, head-bound-v2, verifier 6170607, merger 6170959, reviewer
  46081290 (hnat1504, write, non-admin), minimumReviews=1. Required checks
  mach/trusted-evidence-head-v2/App 6170607 and verify/App 15368.
  Auto-merge false, squash true, providerWrites=false, liveStagesEnabled=false.
- Effective admin/maintain/push actors reported by inspection: phucledien
  (14150687), luantranminh (25551568), trongnguyen2706 (32726654),
  phuwn (37581250). Owner confirmed these are trusted humans. This does
  not establish exclusive custody, org/team grant review, or human worker
  denial; keep agent away from privileged credentials and authority host.
- Operator reports local exact previously used execution image
  `sha256:686e765c6ec1020f946ba08ab7892890b832ba7109c6f957d461266976d62128`
  and freshly generated v2 Ed25519 public SPKI DER SHA-256 fingerprint
  `2af5b6bc49fc0cab00bdec6d86efb17ee6aa64cad84236e558cd27c482c3952c`.
  Both image-id and evidence.pem mode 0600; setup exit 0. No private key
  material collected. Image provenance and local custody still require
  independent review.

PR #79 CI 49083049707 completed 3/3, including Docker and parity on Node 22.
Exact head fee02f6fca4fa4df2a33d76fd14c16c7f6a26058, tested and synthetic
tree e6a59785a96d379f6920ea38b497824134411f82; squash df235037b1452f5d805ab2cea4e49dfc94bc3ae4 has the same tree and single parent
821fe1c1bb0b342a2691e8d959ec745dd235e3ad.

### Independently observed control fixtures

Both in fomodoro/mach-sandbox-v2-positive, ID 1493816260, author 14150687.
Main remains protected at b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5,
tree 754d05b32882e86637fa3d406d408f74c3d73604.

| Pin | Positive control | Negative control |
| --- | --- | --- |
| PR | [#1](https://github.com/fomodoro/mach-sandbox-v2-positive/pull/1) | [#2](https://github.com/fomodoro/mach-sandbox-v2-positive/pull/2) |
| Branch | mach-v2-positive-control | mach-v2-negative-control |
| HEAD | 716e9a10abcabeed7a03c3441fd9bbdd18922916 | 58b2a275733f14e7c5d0d5f642ceba5f34249ff7 |
| Tree | dd5bf08867f65b366f9457bfcf329aa113ff74fd | a65d84a455f2c91dd53529ebc8d94efc1195085d |
| Observed synthetic | 41e1fcd5bd055e7a5d833f7c11ca660482ac225e | df1e33f5f80b2a6636653b6df0ce227e3a6701a4 |
| Quote blob | 6840b514da773a14758154d31c62fe034eb36c19 | 5fe425c6162bc1a74c1a3cd330da89ac9e430fc7 |
| Expected gates | build pass, test pass | build pass, test fail |

Each head has exactly one parent (baseline); each synthetic has baseline
and candidate parents and matching tree. All 12 file paths/modes and
blobs independently compared against the reviewed seed; only quote.go
changes, exactly as in the historical fixtures. Both open, auto-merge
unset. Initial ordinary check inventory on HEAD: positive 150989527686
success, 150989607267 in progress; negative 150989566796 failure,
150989617695 in progress, all App 15368. No checks on either observed
synthetic; no trusted v1/v2 signals observed on these four revisions.
Ordinary CI not yet settled at this observation; do not infer isolated
gate results. Synthetic SHAs may regenerate and require fresh observation.

No live stage approved. Both compiled allowlists stay empty. These are
verification-only control fixtures, not a positive publication/merge
candidate or separate negative provider-probe repositories. Do not publish
checks or merge either control PR. Next: independently review exact positive
HEAD, settle ordinary CI, prepare and inspect local bare objects and
authority host custody, review concrete preflight/verify-only pins in a
separate PR before any runner dispatch. All live VERIFY-016d cases remain
open. No v1 changes, protection mutation, token mint or activation.
