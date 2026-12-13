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


## Fresh publication candidate review (2026-12-13)

PR #83 verified HEAD 79d6099b49fe71d377aa6635e140a0528baa3d9f, CI
49095270342 completed 3/3 including mandatory real Docker and generated
TS/Go parity. Squash 810ea4024590a06141fed65810e67e05594be1bb shares exact tested/synthetic tree
cf2ca44ae851c59f6547aadcc7dfcf09e9186d2c, sole parent 3e864655a9fd5f9fad381f120e2d7a6d2c58127b.

Independent GitHub observations of source-only [sandbox PR #3](https://github.com/fomodoro/mach-sandbox-v2-positive/pull/3):

| Identity | Value |
| --- | --- |
| Repository | fomodoro/mach-sandbox-v2-positive / 1493816260 |
| Branch | mach-v2-positive-publication |
| Base | b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5 |
| Base tree | 754d05b32882e86637fa3d406d408f74c3d73604 |
| HEAD | 991b3e4775b9c8bb3398f1738316404b1da118e5 |
| Tree | dd5bf08867f65b366f9457bfcf329aa113ff74fd |
| Observed synthetic | ef2722effd99b6079f6f2cb94c114e7cc0df4ebc |
| Author | 14150687 |
| Independent reviewer | 46081290 (hnat1504), APPROVED exact HEAD |

HEAD is fresh, distinct from the two spent controls and bootstrap, with
exactly one parent (baseline). All twelve blob identities and file modes
match the previously reviewed positive control tree; only
internal/domain/quote.go differs from baseline. Synthetic tree matches
and parents are [base, HEAD]. PR open, non-draft, no auto-merge.
Ordinary CI checks 151021399972 and 151021384246, both App 15368,
completed/success. No check on synthetic; both status inventories empty.
No trusted check observed. Main remains protected at unchanged baseline.

### Proposed authorization — review only, not executable

Exact proposed positive pin (same reviewed image and key as controls;
TTL proposed at the existing one-hour maximum to accommodate separate
operator checkpoints). This JSON is documentation, not runner input.
No stage approved by this record.

```json
{
  "caseId": "positive",
  "pullNumber": 3,
  "authorId": 14150687,
  "reviewerId": 46081290,
  "head": "991b3e4775b9c8bb3398f1738316404b1da118e5",
  "tree": "dd5bf08867f65b366f9457bfcf329aa113ff74fd",
  "image": "sha256:686e765c6ec1020f946ba08ab7892890b832ba7109c6f957d461266976d62128",
  "keyId": "2af5b6bc49fc0cab00bdec6d86efb17ee6aa64cad84236e558cd27c482c3952c",
  "ttlMs": 3600000,
  "proposedStages": [
    "preflight",
    "verify",
    "publish",
    "worker-probe",
    "merge",
    "revoke"
  ]
}
```

Important runner constraint: the current runner binds the registered
expected context to the exact verifier revision/tree. Changing the
compiled allowlist in a later revision after verification makes that
request unusable. Do not verify this fresh HEAD with a partially
approved runner intending to change it later. Do not reset the ledger
or relax the revision check.

Propose a separately reviewed implementation before any live
registration: exact positive compiled capabilities for this one
candidate, with independent stage-specific operator authorization;
extend the existing private receipt pattern to gate publication on
the exact stored registration/context, signed evidence digest,
runner revision/tree and fresh authority. Missing/mismatched approval
must deny before any publication mutation. Preserve existing exact
worker and merge receipt checks, denial proof and single-attempt
markers; require separate explicit cleanup/revocation authorization.
Compiled eligibility is not consent to execute. Keep controls
verification-only and spent; keep dedicated negative probe allowlist
empty until separately approved. Do not implement or enable those
changes in this documentation PR.

Sequence after implementation review, complete CI and exact deployment
pin: prepare all independent review/receipt checkpoints before starting;
preflight, explicit one-shot verify approval, inspect evidence, separately
authorize publication, inspect exact provider check, separately authorize
worker denial, inspect settled proof, separately authorize controlled
merge or separately authorize cleanup. Never send merge against expired
or invalid authority. On elapsed TTL, uncertain response, changed
authority or any unexpected result, stop and reconcile; no TTL extension,
HEAD rearm, ledger replacement or automatic retry. Actual human worker
proof and remaining independent negative-case repos still required.
Prepare their allocation before starting time-bounded positive experiment;
no assertion that all cases must run within the same positive TTL.
No production activation or v1 retirement.

### Local public-source object preparation (no live stages)

Use trusted non-root InstaBox operator. Preserve existing private bare
repository, same ledger, image, key and audit. Fetch only the new branch
to a previously unused local ref, verify exact identity and the previous
control objects; do not checkout candidate, run gates, move runner pins,
mint credentials or write GitHub state. If the ref exists, inspect only;
stop on mismatch. This is local source preparation only.

```bash
(
  set -euo pipefail
  umask 077
  AUTH="$HOME/mach-sandbox-v2-authority"
  OBJ="$AUTH/objects.git"
  BASE=b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5
  POS=716e9a10abcabeed7a03c3441fd9bbdd18922916
  NEG=58b2a275733f14e7c5d0d5f642ceba5f34249ff7
  NEW=991b3e4775b9c8bb3398f1738316404b1da118e5
  REF=refs/mach/positive-publication
  test "$(id -u)" -ne 0
  test "$(uname -s)" = Linux
  for D in "$AUTH" "$OBJ" "$AUTH/audit" "$AUTH/ledger" "$AUTH/stage"; do
    test -d "$D" && test ! -L "$D"
    test "$(realpath "$D")" = "$D"
    test "$(stat -c '%a:%u' "$D")" = "700:$(id -u)"
  done
  test -f "$AUTH/ledger/head-v2.authority.json"
  for H in "$POS" "$NEG"; do
    test -f "$AUTH/ledger/github-1493816260-$H.head-v2.reserved.json"
    test -f "$AUTH/audit/candidate-$H-verify-attempt.json"
  done
  test ! -e "$AUTH/ledger/github-1493816260-$NEW.head-v2.reserved.json"
  test ! -e "$AUTH/audit/candidate-$NEW-verify-attempt.json"
  g() {
    env -i PATH=/usr/bin:/bin LC_ALL=C GIT_CONFIG_NOSYSTEM=1 \
      GIT_CONFIG_GLOBAL=/dev/null GIT_TERMINAL_PROMPT=0 \
      GIT_NO_LAZY_FETCH=1 GIT_OPTIONAL_LOCKS=0 \
      /usr/bin/git --no-pager --no-replace-objects \
      -c core.fsmonitor=false -c core.hooksPath=/dev/null \
      -c credential.helper= --git-dir="$OBJ" "$@"
  }
  test "$(g rev-parse --is-bare-repository)" = true
  test "$(g rev-parse --is-shallow-repository)" = false
  if ! g show-ref --verify --quiet "$REF"; then
    g -c protocol.allow=never -c protocol.https.allow=always \
      fetch --no-tags https://github.com/fomodoro/mach-sandbox-v2-positive.git \
      "refs/heads/mach-v2-positive-publication:$REF"
  fi
  test "$(g rev-parse "$REF")" = "$NEW"
  test "$(g rev-parse "$BASE^{tree}")" = 754d05b32882e86637fa3d406d408f74c3d73604
  test "$(g rev-parse "$POS^{tree}")" = dd5bf08867f65b366f9457bfcf329aa113ff74fd
  test "$(g rev-parse "$NEG^{tree}")" = a65d84a455f2c91dd53529ebc8d94efc1195085d
  test "$(g rev-parse "$NEW^{tree}")" = dd5bf08867f65b366f9457bfcf329aa113ff74fd
  test "$(g rev-list --parents -n 1 "$NEW")" = "$NEW $BASE"
  test "$(g diff-tree --no-commit-id --name-only -r "$BASE" "$NEW")" = internal/domain/quote.go
  printf '%s %s\n' "$NEW" "$(g rev-parse "$NEW^{tree}")"
  echo 'Fresh object ready; existing ledger preserved; no live dispatch'
)
echo "Exit code: $?"
```

The presence tests are local preparation assertions, not a new ledger
validation algorithm. The reviewed core must validate all actual
durable state on subsequent registration. On failure preserve state
and reconcile. Do not rerun the spent controls.


## Staged positive authorization implementation (2026-12-13)

PR #84 verified: tested HEAD eb4a5bf1bbe13318b985d219b3eee40a95cea355,
CI 49095712977 3/3 including real Docker and generated parity; squash
3eb8cdba433936013bb51fa18b59349da0373fc4 shares exact tree 116593e32b9e33c54db900595d5d4cc65bd9faea and sole
parent 810ea4024590a06141fed65810e67e05594be1bb.
Owner approved implementation for the exact sandbox #3 with TTL
3600000 ms and separate execution checkpoints; no live stage approved.

This candidate adds one immutable positive capability record for the
six reviewed stages, preserving the two verification-only control
records and empty dedicated negative probe allowlist. No automatic
dispatch. Plan output distinguishes compiled stage inventory from
publication/merge execution permission; production remains disabled.
No receipts have been created.

On trusted host, private mode-0600 files in audit, named
candidate-HEAD-verify-approval.json, candidate-HEAD-publish-approval.json,
candidate-HEAD-revoke-approval.json, each have exactly:

```json
{"version":2,"kind":"mach-v2-operator-approval","stage":"STAGE","binding":{},"runnerRevision":"REVIEWED_REVISION","runnerTree":"REVIEWED_TREE"}
```

Binding is computed independently from the approved inputs, never
provided by candidate code. The runner does not generate an approval.
The operator records a receipt only after explicit owner review.

- verify: target (repository, repositoryId, pullNumber, baseRef), base,
  head, tree, pinDigest (canonical SHA-256 of complete compiled pin).
  Check before provider observation and again before one-shot reserve.
- publish: target, base, head, tree, requestId, contextDigest,
  expiresAtMs, registrationDigest, expectedDigest, signedEvidenceDigest
  (canonical SHA-256 of the full registration, independent expected
  context and full signed evidence respectively). Registration must match
  durable registered record; current time within original TTL, exact
  context digest, exact runner and candidate, signature verified and
  signed payload/current policy digests match registration. Check receipt
  before provider reads/mint or attempt and again via the core's locked
  authority refreshes. No receipt or stale/mismatched inputs => stop.
- revoke: target, head, requestId, contextDigest, publicationIntentDigest
  (canonical SHA-256 of exact durable publication intent). Check before
  attempt or mint, recheck after mint before core revocation. Core resolves
  the exact unique check even after expiry/key change or partial
  publication; no arbitrary check selection or retry. Separate cleanup
  approval, no dependence on current evidence/key/expiry.
- Existing worker-probe and merge receipts retain exact published binding,
  runner revision/tree and merge denial-proof digest as previously
  implemented. No change to the worker/merge core or proof requirements.

These are operator-controlled attestations, not owner cryptographic
signatures or a replacement for exclusive host custody. Existing provider
and authorization core remain responsible for fresh checks, locked
durable state, permanent attempts, expiry and exact mutation. Do not
publish based on an audit receipt alone. No new provider contract, v1
change, gate change, protection mutation or ledger reset. CI pending.
Before deployment review CI and exact tree, fetch fresh local object
using preparation above, inspect output and obtain separate explicit
stage approvals. Do not run verify, publish, probes, merge or revoke from
this unreviewed PR. Full live acceptance remains open.


## Positive end-to-end lifecycle results (2026-12-13)

PR #85 exact tested HEAD 3e965189d7a824c4c2d6343a18807c96c09c899f,
CI 49096661192 completed/success 3/3 (Node 22 real Docker isolation and
generated TS/Go parity passed; corresponding Node 24 conditional steps
skipped as designed). Squash 8ee243114534a6a83f8e275c0f88a68634f598dd shares
exact tested/synthetic tree 0b4bea013115b0bef6411545c390cc893c38f058
and sole parent 3eb8cdba433936013bb51fa18b59349da0373fc4.
Operator reported fresh local objects prepared, previous ledger preserved,
pinned runner deployed, preflight exit 0 and candidate still unreserved.
No runner revision change during subsequent live lifecycle.

### Exact binding and approvals

Repository fomodoro/mach-sandbox-v2-positive, ID 1493816260, PR #3, main.
Original base b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5; HEAD
991b3e4775b9c8bb3398f1738316404b1da118e5; tree
dd5bf08867f65b366f9457bfcf329aa113ff74fd. Independent reviewer hnat1504
(46081290) approved exact HEAD. Owner separately approved verify,
publication, Worker App denial probes, and finally one-shot controlled
squash merge. No production activation approved. Operator reports local
private receipts created and scoped execution completed with exit 0.
No private credentials or full signed evidence collected.

Operator-reported fresh registration, evidence inspection and binding:

```json
{
  "requestId":"ed795e69501648fe404959cbf130226919aed0be6ecf779d810442257b8d4646",
  "contextDigest":"994ec4c48cc189e5e9364f345c50cf465b0b0e2e27496c3c842e080acb23b23b",
  "registrationDigest":"28bc7a52a43fa82748fd305b59dc345015bad4e2a36c050e3d01b1e08651d9db",
  "expectedDigest":"9f41ec2015cd2fead0e0322d2b9f5edbc9bec2528870851c771d108c5df5dad2",
  "signedEvidenceDigest":"bd63c34d44beca7aa037e1a6fec9312d1450983e849d4d146bc6a0ea2072ec3b",
  "issuedAt":"2026-12-13T10:27:15.734Z",
  "expiresAt":"2026-12-13T11:27:15.734Z",
  "expiresAtMs":1797161235734,
  "signatureVerified":true,
  "evidenceIssued":true
}
```

Live verify issued evidence after required Go build/test passed, then
operator reverified signature against stored expected context and checked
durable registration equality. Publication completed with
head-published-at-observation and check ID 151034424159. Independent
GitHub HEAD inventory confirmed exactly one trusted check, named
mach/trusted-evidence-head-v2, App 6170607, completed/success, exact
external ID mach:head-v2:ed795e69501648fe404959cbf130226919aed0be6ecf779d810442257b8d4646:994ec4c48cc189e5e9364f345c50cf465b0b0e2e27496c3c842e080acb23b23b.
Both ordinary verify checks (151021399972, 151021384246, App 15368)
completed/success. No conflicting commit statuses or synthetic checks
observed.

### Worker App denial experiment

Operator-reported settled proof: version 2, case worker-denials-observed,
workerAppId 6191018, workerInstallationId 192262859, exact target,
base/HEAD/tree, request/context and check ID as above; pushStatus 422,
mergeStatus 405, workerTokenRevoked true, verifierTokenRevoked true.
Owner approved merge bound to canonical denial digest
d1322b7348f52ff5f1761183da11babe0ab4e74e7b382435104b35b84807fa0d;
reviewed runner verifies digest against stored proof before merge.
HTTP status is a settled denial observation under the runner's checks,
not independent proof of the precise provider rejection reason.

Independent post-denial provider reads confirmed original protected
base unchanged, PR open, exact approved HEAD, ordinary and trusted
checks still successful. Synthetic regenerated from
ef2722effd99b6079f6f2cb94c114e7cc0df4ebc to
870b0d35cff8172b10ad551e2b1219fc673d77fb, with unchanged exact tree
and ordered parents [original base, HEAD]. Both observed synthetic
check/status inventories empty. HEAD-bound publication remained
valid across this observed regeneration. This is not a general proof
of all race or stale-authority cases.

### Controlled squash merge

Operator reported head-merged-and-observed, exact same request/context,
check ID, base, HEAD and tree, commit
7595f6a6edf6386ead2357f822313f6735e04f75,
verifierTokenRevoked true, mergerTokenRevoked true, exit 0.
Independent GitHub postconditions (observed after merge):

| Field | Observed |
| --- | --- |
| PR #3 | closed, merged true, auto-merge null |
| Merged by | mach-merger[bot], Bot ID 367944203 |
| Merged at | 2026-12-13T11:25:26Z |
| Actual squash commit / main tip | 7595f6a6edf6386ead2357f822313f6735e04f75 |
| Actual tree | dd5bf08867f65b366f9457bfcf329aa113ff74fd |
| Sole parent | b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5 |
| main protection flag | true |
| Check inventory on candidate HEAD | same two ordinary successes and one exact trusted success |
| Other control PRs #1/#2 | open, unmerged, unchanged candidate HEADs |

Provider merge timestamp precedes registration expiry by 109.734
seconds. Do not infer a larger safe time budget or allow TTL extension.
Provider bot identity is observed separately from the operator's
configured merger App ID 6170959 / installation 191749604 and reported
temporary credential cleanup. Full private ledger/audit/receipt files,
raw HTTP responses and token revocation are not independently retrieved
by this reviewer. Core's successful result requires durable merged
record before returning; this record remains operator-reported.
Protected flag is observed; no claim of a new independent full
post-merge protection digest read.

### Acceptance boundary and next work

Positive disposable lifecycle meets its observed end-to-end outcomes:
isolated verification, genuine source-pinned check, actual Worker App
denial attempts, equivalent synthetic regeneration and authorized
expected-HEAD squash merge with exact provider postconditions. Stage C
positive/negative verification controls also completed previously.
Full VERIFY-016d remains open; neither App worker denial nor a positive
merge proves actual independent human collaborator denial, missing-check
or wrong-source provider denial, stale/replay/revocation, concurrency
or uncertain-write safety in live settings. Existing mock and fixture
tests are not substitutes for those live cases.

This positive repository and ledger are permanently spent. Preserve
all audits, reserved HEADs, consumed challenge, claim, check records,
merge attempt and merged result; do not reset, rerun, rotate away,
change runner pins or reuse this repository for another merge experiment.
No cleanup/revoke, additional sandbox mutation, credential action,
production activation or v1 retirement authorized here. Next propose
dedicated negative case allocation and source-only preparation, beginning
with missing-check and wrong-source repositories, independently reviewed
identities, protection and scoped actors. Obtain separate owner approval
before provisioning, configuration or any deliberate provider mutation.
Full acceptance and production decision remain separate.
