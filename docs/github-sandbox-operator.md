# P4d2b2 sandbox operator — Linux-only disposable exercise

Status: PR #61 runner CI verified; PR #63/#64 compatibility fixes merged. PR #65 fixed token cleanup; operator reported verify-only exit 0. First exercise and recovery stopped after HTTP 405 and synthetic merge regeneration. PR #67 stale check reconciliation succeeded (operator exit 0 and independent provider observation). Historical sandbox ledger is spent; do not run exercise/resume/reconcile-stale again. Authorized merge pending. Do not use on
production. This is deliberately pinned to the existing disposable
fomodoro/mach-sandbox repository ID 1492922059, main baseline
68792e0b69b3e4888ee81b021058172b74cb4a2f, valid PR #1 and invalid PR #2
at their exact approved heads and trees. Provider-owned synthetic merge
commits may regenerate before publication; validate their exact ordered
parents and tree, and pin the observed SHA before consuming eligibility.
Reviewer hnat1504 (46081290) approved exact PR #1 HEAD. App/installation
IDs are public; no credentials are in the repository.

## Prepare an independently controlled Linux host

Use a separate Linux VM (ARM64 or x86-64) on a machine you control.
Node 22+, Bun 1.4.5, Git at /usr/bin/git, Docker CLI at /usr/bin/docker
and local rootful Docker Engine are required. Run as nonroot with Docker
access. Do not give the coding agent VM access, Docker socket, keys,
credentials, ledger or operator checkout. Docker access is effectively
host privileged; never share that trust boundary with workers. Do not
run this on a normal agent checkout, GitHub Actions candidate workflow,
macOS host or remote Docker endpoint.

Clone the trusted upstream into a new checkout, independently review
and pin the exact CI-verified revision that contains this runner. Check
that the verified tree matches the selected revision. Do not use an
unreviewed branch or run arbitrary candidate checkout commands.

```sh
git clone https://github.com/phucledien/mach-stack.git
cd mach-stack
# Replace VERIFIED_REVISION with the independently reviewed, CI-passing SHA.
git checkout --detach VERIFIED_REVISION
bun install --frozen-lockfile
umask 077
AUTH="$HOME/mach-sandbox-authority"
mkdir -m 700 "$AUTH" "$AUTH/ledger" "$AUTH/stage"
git rev-parse HEAD > "$AUTH/verifier-revision"
git clone --bare https://github.com/fomodoro/mach-sandbox.git "$AUTH/objects.git"
chmod 700 "$AUTH/objects.git"
git --git-dir="$AUTH/objects.git" fetch --no-tags origin \
  refs/pull/1/head:refs/heads/proof-pr1 \
  refs/pull/2/head:refs/heads/proof-pr2
```

Run commands only in the trusted host; all files in AUTH are independent
authority data. Never put AUTH in a checkout or agent-accessible directory.
The runner does not perform network acquisition of candidate Git objects,
run candidate hooks or execute candidate code on the host.

Build the reviewed Go fixture image separately from the candidate.
Review base image provenance and contents as appropriate; this is a
fixture recipe, not a production attestation.

```sh
docker build --pull -t mach-sandbox-go:fixture \
  -f languages/go/verification/isolated.Dockerfile .
docker image inspect --format '{{.Id}}' mach-sandbox-go:fixture > "$AUTH/image-id"
```

The Dockerfile uses Go 1.27.4 and checks the toolchain version. The
execution API receives the immutable local image ID and performs no pull.
The recipe does not copy candidate code into the image. Use the
independently reviewed upstream checkout as build context (or a separate
empty context with the same Dockerfile).

## Credentials

Securely transfer the two existing App RSA PEM files into the VM
using your own trusted local mechanism, never chat or GitHub. Name them
verifier.pem and merger.pem under AUTH. Create a separate Ed25519
evidence signing key, not either GitHub App RSA key. The reader PAT is
read-only and separate from the Apps.

```sh
# Replace paths below with actual VM-local files.
install -m 600 /path/to/verifier.pem "$AUTH/verifier.pem"
install -m 600 /path/to/merger.pem "$AUTH/merger.pem"
openssl genpkey -algorithm ED25519 -out "$AUTH/evidence.pem"
chmod 600 "$AUTH/evidence.pem" "$AUTH/image-id" "$AUTH/verifier-revision"
# Bash: type the reader PAT at the hidden prompt.
read -rsp 'GitHub reader token: ' READER; printf '\n'
printf '%s' "$READER" > "$AUTH/reader.token"
unset READER
chmod 600 "$AUTH/reader.token"
```

Reader: Administration, Contents, Pull requests, Commit statuses and
Metadata read, sandbox only. Verifier App 6170607/191740991: Checks write,
Metadata read. Merger App 6170959/191749604: Contents write, PR read,
Metadata read. The runner authenticates both Apps with RS256, verifies
exact installation permissions, mints short-lived repo-scoped tokens and
checks repository scope. Checks reads use Verifier token. The runner
attempts token revocation in finally and never prints keys/tokens.
The reader PAT's complete scope/custody is an operator prerequisite.
Do not grant the worker an admin or merger credential.

## Step 1 — Verification-only

```sh
node scripts/sandbox-operator.ts verify "$AUTH"
```

No protected-branch or check-run mutation. Verify-only confirms temporary check-token revocation before executing the synchronous Docker gates; provider requests disable connection reuse and report sanitized transport codes. Unconfirmed revocation is a failed run, not permission to continue. Negative candidate must
produce go-build passed and go-test failed through real isolated
execution; no signed evidence issued. Positive candidate must issue
in-memory evidence after both full required gates pass. The runner
prints redacted JSON case summaries, not candidate diagnostic output.
This is not a provider merge proof. The separate Go architecture
proof stays in upstream CI; the generated native required plan is
unchanged. If anything differs from the pinned revisions, fail closed
and review a new fixture; never edit the pins just to pass.

## Step 2 — Explicit disposable provider exercise

Run only after upstream CI and verification-only pass, and after
independent operator approval. Freeze authority, App credentials,
repository settings, review and PR mutations for the experiment.
Ensure this is the sole authority host, no automatic merge, no other
holder of merger credentials and no admin/worker setting changes.
The current coding connector has user-level admin access; it is not
the non-admin adversarial worker needed for the full proof matrix.

```sh
node scripts/sandbox-operator.ts exercise "$AUTH"
```

This command DOES perform live writes to the sandbox, including one
deliberate negative merge attempt on valid PR #1 while its trusted
check is absent, and one authorized positive squash merge if and only
if the negative attempt is rejected and all fresh checks pass. The
missing-check probe records HTTP 403/405/409/422, verifies unchanged
base and open/unmerged PR; the code alone does not prove the denial
reason. If the provider unexpectedly merges, stop and preserve state.
The runner does not merge PR #2 or weaken any required gates.

It saves a permanent attempt marker before the first merge attempt,
then records the negative isolated report and missing-check proof.
Only then register a fresh P4d1 request, run P4c issuance, persist
signed evidence, publish the source-pinned synthetic merge check and
call the P4d2b2 one-shot controller. That controller revalidates full
contract/context, source pins, review, check inventory and sole actor,
persists its separate merge attempt marker and verifies resulting
parent/tree/tip. Tokens are not passed to the isolated verifier.

Preserve the private ledger. Send only redacted JSON summaries and
nonsecret GitHub commit/check IDs for independent reconciliation.
Never remove attempt markers to rerun; no retry or automatic rollback.
If any live step fails or times out, stop the actor, keep the markers,
and reconcile actual GitHub state before further actions. A successful
first exercise still does not establish worker rejection with valid
checks, source spoofing, replay across PRs or full race/revocation
proof; see the remaining VERIFY-016d matrix. Do not enable production
protection based on this exercise.

## Narrow recovery of the reconciled 2026-12-12 denial

The original exercise returned HTTP 405, unchanged base and open PR #1,
then stopped before request registration because GitHub regenerated its
synthetic merge commit. This is not a retry of a failed/ambiguous authorized
merge. Only this exact independently reconciled history is supported.

After the recovery revision passes CI and is independently pinned, run:

```sh
node scripts/sandbox-operator.ts resume "$AUTH"
```

Only the three original private ledger files are allowed. Their exact
contents, original request/revision, image and protection digest must
match the reconciled denial; recheck live PR/approval, base, source pins,
old and current check/status inventories, exact tree and parents. Re-run
the negative isolated control with the new verifier revision. Do not repeat
the negative PUT. Persist a permanent resume marker and a fresh negative
report before registering a fresh request; retain the original files.
Reverify the positive candidate, pin the fresh observed synthetic SHA
before eligibility consumption and retain the controller's existing
post-publication exact observation and one-shot merge guards. A subsequent
failure requires reconciliation; never rerun resume or delete ledger files.
HTTP 405 alone does not establish the precise provider denial reason.

## Reconcile the stale published success (cleanup only)

The subsequent resume published check 150576349928 but merge returned
HTTP 405 and the synthetic SHA changed again. Do NOT run exercise or
resume again. Keep the original ledger including the permanent merge
attempt. Stop all merge actors and ensure no concurrent operator/provider
writes. After the reconciliation PR passes CI and its exact revision is
independently pinned, run:

```sh
node scripts/sandbox-operator.ts reconcile-stale "$AUTH"
```

This path reads only the reader and verifier App credentials. It requires
the exact historical publication receipt and permanent merge-attempt
record, then verifies the independently pinned check ID, App, HEAD and
external ID against the durable claim inside the existing repository
lock. It updates only that claimed check to completed/failure, re-reads
it and the inventory, writes a new immutable reconciliation proof, reports
branch/PR observations and revokes the temporary App token. It does not
mint a merger token or load the evidence signing key, run gates, register
a request, publish a success, change protection or merge. A permanent
reconciliation-attempt marker blocks repeated execution even if the
outcome is uncertain; stop and inspect GitHub state, do not remove it.
Revocation is not proof of absence of delayed provider writes or a merge
lock. Preserve the entire ledger. HEAD-bound design is approved in
[ADR 0012](adr/0012-head-bound-provider-signal.md) for phased implementation,
not activated. P4d2c.1 is a separate contract/ledger slice, not an operator
command. No migration of this sandbox or ledger.
