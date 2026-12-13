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


## Control verification preparation (2026-12-13)

PR #80 independently verified: CI 49085515815 success 3/3, mandatory
Node 22 real Docker and parity passed. Tested HEAD
44c217a320f8664eb8fea9fd0b2d98b212a556cf, exact tested and synthetic tree
0f0bd49e4f99a33a352800b396694f03db07017c; squash 961e7772d6e701b79d43f32439df4a0b96366cbc has that tree and sole parent
df235037b1452f5d805ab2cea4e49dfc94bc3ae4.

Independent GitHub observations: sandbox #1 latest relevant review
APPROVED by User hnat1504/46081290 on exact HEAD
716e9a10abcabeed7a03c3441fd9bbdd18922916; effective write confirmed.
Sandbox #2 has no reviews. Both candidate/synthetic refs unchanged, both
PRs open, main protected and at baseline. Both verify checks (App 15368)
on each HEAD completed: positive 150989527686 and 150989607267 success;
negative 150989566796 and 150989617695 failure. No checks on either
observed synthetic. No trusted signal observed on these four revisions.
These are ordinary CI observations, not isolated evidence.

### Proposed pins — NOT approved or executable

The following is a review proposal only, not a config file or runner input.
Keep approvedV2Candidates and approvedV2NegativeProbes empty. A later
explicitly authorized implementation PR must pin precisely these cases
and only preflight/verify, with full CI and tests that other stages stay
disabled. Proposed TTL is 1800000 ms (30 minutes), bounded by existing
one-hour maximum; review before use. No positive publication target.

```json
[
  {
    "caseId": "positive-control",
    "pullNumber": 1,
    "authorId": 14150687,
    "reviewerId": 46081290,
    "head": "716e9a10abcabeed7a03c3441fd9bbdd18922916",
    "tree": "dd5bf08867f65b366f9457bfcf329aa113ff74fd",
    "image": "sha256:686e765c6ec1020f946ba08ab7892890b832ba7109c6f957d461266976d62128",
    "keyId": "2af5b6bc49fc0cab00bdec6d86efb17ee6aa64cad84236e558cd27c482c3952c",
    "ttlMs": 1800000,
    "stages": [
      "preflight",
      "verify"
    ]
  },
  {
    "caseId": "negative-control",
    "pullNumber": 2,
    "authorId": 14150687,
    "reviewerId": 46081290,
    "head": "58b2a275733f14e7c5d0d5f642ceba5f34249ff7",
    "tree": "a65d84a455f2c91dd53529ebc8d94efc1195085d",
    "image": "sha256:686e765c6ec1020f946ba08ab7892890b832ba7109c6f957d461266976d62128",
    "keyId": "2af5b6bc49fc0cab00bdec6d86efb17ee6aa64cad84236e558cd27c482c3952c",
    "ttlMs": 1800000,
    "stages": [
      "preflight",
      "verify"
    ]
  }
]
```

### Prepare private local object store (no live runner dispatch)

Run on the trusted non-root Linux authority host as the operator, not
as the worker. Public Git fetch only, no checkout, credentials, candidate
execution or provider writes. Preserve the setup audit and ledger. If an
existing object store is nonempty, do not modify or replace it; inspect
its existing objects only and stop if required pins are absent. For any
failure preserve state and reconcile. No stage approval is implied.

```bash
(
  set -euo pipefail
  umask 077
  AUTH="$HOME/mach-sandbox-v2-authority"
  OBJ="$AUTH/objects.git"
  STAGE="$AUTH/stage"
  BASE=b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5
  POS=716e9a10abcabeed7a03c3441fd9bbdd18922916
  NEG=58b2a275733f14e7c5d0d5f642ceba5f34249ff7
  URL=https://github.com/fomodoro/mach-sandbox-v2-positive.git
  test "$(id -u)" -ne 0
  test "$(uname -s)" = Linux
  private_dir() {
    test -d "$1" && test ! -L "$1"
    test "$(realpath "$1")" = "$1"
    test "$(stat -c '%a:%u' "$1")" = "700:$(id -u)"
  }
  private_dir "$AUTH"
  private_dir "$AUTH/audit"
  private_dir "$AUTH/ledger"
  test -z "$(ls -A "$AUTH/ledger")"
  test -f "$AUTH/audit/credential-preflight.json"
  test -f "$AUTH/audit/bootstrap-proof.json"
  g() {
    env -i PATH=/usr/bin:/bin LC_ALL=C GIT_CONFIG_NOSYSTEM=1 \
      GIT_CONFIG_GLOBAL=/dev/null GIT_TERMINAL_PROMPT=0 \
      GIT_NO_LAZY_FETCH=1 GIT_OPTIONAL_LOCKS=0 \
      /usr/bin/git --no-pager --no-replace-objects \
      -c core.fsmonitor=false -c core.hooksPath=/dev/null \
      -c credential.helper= "$@"
  }
  if [ ! -e "$OBJ" ]; then mkdir -m 700 "$OBJ"; fi
  private_dir "$OBJ"
  if [ -z "$(ls -A "$OBJ")" ]; then
    g init --bare --template= "$OBJ"
    g --git-dir="$OBJ" -c protocol.allow=never -c protocol.https.allow=always \
      fetch --no-tags "$URL" \
      refs/heads/main:refs/mach/main \
      refs/heads/mach-v2-positive-control:refs/mach/positive \
      refs/heads/mach-v2-negative-control:refs/mach/negative
  fi
  test "$(g --git-dir="$OBJ" rev-parse --is-bare-repository)" = true
  test "$(g --git-dir="$OBJ" rev-parse --is-shallow-repository)" = false
  check_tree() {
    test "$(g --git-dir="$OBJ" rev-parse "$1^{tree}")" = "$2"
    printf '%s %s\n' "$1" "$2"
  }
  check_tree "$BASE" 754d05b32882e86637fa3d406d408f74c3d73604
  check_tree "$POS" dd5bf08867f65b366f9457bfcf329aa113ff74fd
  check_tree "$NEG" a65d84a455f2c91dd53529ebc8d94efc1195085d
  for HEAD in "$POS" "$NEG"; do
    test "$(g --git-dir="$OBJ" rev-list --parents -n 1 "$HEAD")" = "$HEAD $BASE"
    test "$(g --git-dir="$OBJ" diff-tree --no-commit-id --name-only -r "$BASE" "$HEAD")" = internal/domain/quote.go
  done
  if [ ! -e "$STAGE" ]; then mkdir -m 700 "$STAGE"; fi
  private_dir "$STAGE"
  test -z "$(ls -A "$STAGE")"
  echo 'Object pins and workspace ready; no live runner dispatch'
)
echo "Exit code: $?"
```

This checks local identities, not complete image provenance or host
custody. Fresh provider reobservation, full blob inventory checks and
scoped temporary credential revocation remain runner prerequisites.
Do not move runner pins, alter protection, reset audit/ledger, mint
credentials, execute candidate, publish or merge during preparation.
Return only output/exit code, and independently confirm host and image
custody (worker cannot access host or credentials; image from reviewed
trusted build). Separately approve the two verification-only stages
before any compiled allowlist change. Actual live acceptance remains open.


## Owner-approved verification-only controls (2026-12-13)

PR #81 exact tested HEAD c73cd5a8909e568dd308a3b5d4f0d1f46b7bd948,
CI 49092991749 completed 3/3 including real Docker and generated parity.
Squash db41b575b70e3d6eda3612ec5b1eb41d14b92c66 has the same tested/synthetic tree
7881571a6058a22f06d72c0c89e50089bba5516e and sole parent 961e7772d6e701b79d43f32439df4a0b96366cbc.

Operator-reported local object preparation (not independently retrieved
from the authority host), exit 0:

```text
b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5 754d05b32882e86637fa3d406d408f74c3d73604
716e9a10abcabeed7a03c3441fd9bbdd18922916 dd5bf08867f65b366f9457bfcf329aa113ff74fd
58b2a275733f14e7c5d0d5f642ceba5f34249ff7 a65d84a455f2c91dd53529ebc8d94efc1195085d
Object pins and workspace ready; no live runner dispatch
Exit code: 0
```

Owner explicitly confirms image from the trusted reviewed build and no
worker access to the authority host or privileged credentials. Owner
approves verification-only for the two exact control records above,
including the proposed 30-minute TTL. This is operator/owner attestation,
not proof of a live denial or independent host audit.

The two previously proposed pins are now compiled in the candidate
configuration, pending independent PR review and full CI. No production
activation; no approved positive publication target, no negative provider
probe targets. Only preflight and verify are eligible for these two
controls. Existing provider and evidence logic, protected inputs and
gates are unchanged. Tests require immutable exact pin data, reject all
unapproved cases and stages before I/O, and preserve the existing
adversarial fixture tests. Offline plan describes the compiled controls
but cannot dispatch them. Full CI pending.

After reviewed merge and exact CI/tree verification, independently pin
the clean merged runner revision and tree on InstaBox (not this
unreviewed branch). Then run the two preflights separately, inspect both
outputs and only then run the one-shot verify controls separately.
Preflight uses a scoped temporary verifier token, revoked before
candidate execution; neither control writes a check or calls merge.
Expected negative: build passes, test fails, evidenceIssued=false;
positive: both pass, evidenceIssued=true. Keep all receipts private,
return only redacted output. Never reset/rearm a spent HEAD, ledger or
audit, or retry an uncertain verification attempt. No automatic
continuation. These controls cannot be repurposed for publication or
merge; remaining live VERIFY-016d matrix is not established.


## Live verification-only control results (2026-12-13)

PR #82 independently verified: tested HEAD ec3727628408137446aa9cacc53684b0959464f3,
CI 49093884255 success 3/3, real Docker and generated TS/Go parity passed
on Node 22. Squash 3e864655a9fd5f9fad381f120e2d7a6d2c58127b shares the exact
tested/synthetic tree 49cd1fc2622cbb6095d462fce417a15913e97190 and sole
parent db41b575b70e3d6eda3612ec5b1eb41d14b92c66.

Operator-reported InstaBox preflight output (both controls, exit 0):

```json
{"case":"positive-control","stage":"preflight","head":"716e9a10abcabeed7a03c3441fd9bbdd18922916","tree":"dd5bf08867f65b366f9457bfcf329aa113ff74fd","merge":"41e1fcd5bd055e7a5d833f7c11ca660482ac225e","providerWrites":false}
{"case":"negative-control","stage":"preflight","head":"58b2a275733f14e7c5d0d5f642ceba5f34249ff7","tree":"a65d84a455f2c91dd53529ebc8d94efc1195085d","merge":"df1e33f5f80b2a6636653b6df0ce227e3a6701a4","providerWrites":false}
```

Operator-reported one-shot live isolated verification, negative first
and then positive, overall exit 0:

```json
{"case":"negative-control","head":"58b2a275733f14e7c5d0d5f642ceba5f34249ff7","tree":"a65d84a455f2c91dd53529ebc8d94efc1195085d","evidenceIssued":false,"providerWrites":false}
{"case":"positive-control","head":"716e9a10abcabeed7a03c3441fd9bbdd18922916","tree":"dd5bf08867f65b366f9457bfcf329aa113ff74fd","requestId":"ca011a76e42a2d1eb8a338e62ae4b4e2577a2f32031a2d43fb57d26c69637b53","evidenceIssued":true,"providerWrites":false}
```

The exact reviewed runner only returns the negative result after observing
build passed/test failed and no evidence; the positive result requires
issuance and successful local signature verification against independent
expected context. Both results require completion of the scoped verifier
token observation/cleanup path. The local outputs and audit/ledger state
are operator-reported, not independently retrieved or reverified here.
No private signing key, token, or full signed evidence was collected.

Independent GitHub observations after these results: sandbox ID 1493816260
protected main remains b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5.
PR #1 and #2 remain open, non-draft, unchanged HEAD/base/synthetic
identities; reviewer 46081290 approval remains on exact #1 HEAD.
Both ordinary checks on #1 HEAD are completed/success (150989607267,
150989527686), both on #2 HEAD completed/failure (150989617695,
150989566796), all App 15368. Neither synthetic has a check; all four
revisions have empty status inventories and no trusted v1/v2 checks.
No sandbox mutation performed for this evidence record.

### Next boundary

Stage C verification controls meet their expected outcomes based on the
operator report and independently reconciled provider state. This does
not establish actual provider denial, live publication, replay/race
behavior, or authorized merge liveness. All remaining VERIFY-016d cases
in the live deployment plan are mandatory.

Both control HEADs are reserved permanently; positive evidence is
verification-only and must not be published or reused. Do not reset,
rotate away or clear the existing repository ledger, audits, or signing
key to rerun them. Next, separately approve source-only preparation of a
fresh positive publication candidate with a new single-parent HEAD and
reviewed exact positive tree, unchanged protected blobs, ordinary CI and
independent exact HEAD review. Preserve the same repository ledger.
Prepare independently reviewed pin/stage configuration and local object
fetch instructions. Do not authorize publication, worker probe, merge
or other provider mutations merely by preparing this candidate. Review
the fresh request TTL and stage-specific approval sequence before
verification; a spent or expired HEAD is never rearmed. Dedicated
negative provider cases and actual human worker proof remain separately
reviewed experiments. No production activation or v1 retirement.
