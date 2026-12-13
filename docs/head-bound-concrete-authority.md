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
