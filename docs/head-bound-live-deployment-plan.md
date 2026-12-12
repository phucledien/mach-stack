# P4d2c.5 — Fresh HEAD-bound sandbox deployment and live proof plan

Status: **Deployment plan approved by project owner; concrete configuration and live activation not approved.**
Requirement: VERIFY-016d. Design approved in
[ADR 0012](adr/0012-head-bound-provider-signal.md); deployment is a separate
decision. [P4d2c.1](../specs/head-bound-authorization.md),
[P4d2c.2](../specs/head-bound-publication.md),
[P4d2c.3](../specs/head-bound-merge.md) and
[P4d2c.4](head-bound-adversarial-evidence.md) are implementation/CI verified.
PR #71 CI 48962147876 passed Node 22/24, native Go, real Docker and generated
TS/Go parity; tested HEAD f25d1dab869e394a0feee22b39a836446dd64d68,
merged 29c2b933e2f5d6529d0a4673205221526549692d, exact tree
7daef43616ba514de605e86ebaf309b18dad7291. This is not a live v2 result.

## 1. Approval boundaries and non-goals

This document proposes the following sequential stages. Review of this
plan does not authorize production changes or an immediate live merge.

| Stage | Deliverable | Required approval / exit |
| --- | --- | --- |
| A | This deployment plan and full live acceptance mapping | Owner review before provisioning |
| B | Fresh organization-owned disposable repositories, scoped identities, fixture baseline and exact config pins; reviewed v2-only runner and negative probe harness | Explicit scoped provisioning approval; separate runner/config PR with full CI and verified merged tree |
| C | Read-only preflight, real isolated positive/negative controls, independently verified actor permissions and protection configuration | Operator and reviewer approve exact config and evidence; no successful candidate check or merge yet |
| D | Source and worker denial probes, invalid/stale/replay/revocation/race cases on assigned disposable fixtures | Separate explicit approval of each mutation class and target; no automatic continuation after uncertain outcomes |
| E | One positive authorized merge on untouched dedicated positive sandbox, with worker-denial controls and exact postconditions | Explicit approval of exact repository/base/HEAD/tree/authority and one-shot attempt |
| F | Independent review of full live evidence and cleanup | All required cases actually observed; blocked cases remain pending; separate production decision |

Do not use mach-stack/main or fomodoro/mach-sandbox (v1 repository ID
1492922059). Preserve its spent ledger, check 150576349928 (observed failure),
old Apps/credentials/protection and both original PRs. No v1-to-v2
migration, fallback, reuse of candidate evidence, or protection removal.
The plan PR itself did not provision anything. Subsequent preparation
seeded the owner-created positive repository; see the provisioning packet. Existing required
verification gates and workflows remain mandatory; no new gate skip,
manual success check or admin bypass to obtain a passing experiment.

## 2. Repository and actor design — proposed, identities unassigned

Use a fresh public nonarchived organization-owned disposable repository
for the positive path (now seeded as fomodoro/mach-sandbox-v2-positive,
ID 1493816260). Prepare the positive repository first; defer additional
case repositories until their cases are ready. This does not remove any
required live acceptance case.
Additional disposable case repositories, each with independently reviewed
immutable repository ID, baseline, protection and its own ledger, are
needed for destructive/uncertain or deliberately denied protected-write
experiments. Names, number of repositories and permissions are subject
to review; do not assume they exist. Reuse the reviewed Go backend
fixture semantics (valid behavior-preserving change and invalid quote
regression); regenerate source and commit identities, review protected
blobs, test/spec/CI and exact baseline for each repository. Preserve every
native gate and ordinary CI check; do not import v1 claims or evidence.

The v2 controller has a permanent repository-wide merge attempt marker.
Reserve each HEAD once in the repository ledger, even if verification
fails. No ledger per PR, no ledger reset/snapshot restore, no replacement
ledger for the same repository. Non-mutating cases may share a repository
only if planned ahead with distinct HEADs/requests, independent review,
no ambiguous provider writes and no polluted candidate inventories.
Use a separate fresh repository for any probe that can spend an attempt
or create conflicting state, and for cases that change protected base.
Do not rearm a failed experiment. New case repo is a distinct approved
experiment, never an automatic retry.

| Actor | Scope and evidence |
| --- | --- |
| Configuration owner | Independently managed org/repository admin; can configure but never bypass for a probe; freeze changes during each authority attempt |
| Worker | Actual non-admin account, branch/PR access only, no protected-branch permission or bypass; independently verify organization role, team membership, effective repository permission and token scope; do not use the current admin coding connector |
| Reviewer | Independent human, not author or worker; exact HEAD approval, pin ID and review decision |
| Reader | Fine-grained repo-only Administration, Contents, PRs, Commit statuses, Metadata read; no write permissions; identity and scope recorded |
| Verifier App | Separate disposable-only App/installation, Checks write and Metadata read only; no Contents write or admin; verify exact App and installation IDs and minted token scope |
| Merger App | Separate disposable-only App/installation, Contents write, PR read, Metadata read only; no Checks write or admin; sole permitted protected writer, not a bypass actor |
| Evidence key | Separate Ed25519 key, public fingerprint pinned; never use App RSA key; no worker access |
| Optional spoof actor | Separately approved non-trusted source with minimal sandbox-only status/check-write capability; never the verifier/merger; distinguish inability to create spoof from provider rejection of a successfully created spoof |

Prefer reuse of the existing separate verifier and merger Apps after
review of exact installation access, unchanged permissions, single-repo
minted token scope and independent custody. Do not broaden installation
access before review; if reuse is unsafe, provision separate Apps. Use a
fresh v2 evidence key and ledger. Operator must confirm availability of an
actual independent non-admin worker and separate human reviewer before
proceeding. Record identity, scopes, installation repository selection,
organization membership/teams and effective restrictions using independent
owner/reader observations, not a token string or user assertion alone.
No passwords, PATs, App PEMs, JWTs or tokens in Git, chat, CI or candidate
worktree. The worker runs outside the authority host.

## 3. Protection baseline and source pinning

Seed the reviewed fixture baseline before granting worker access. Owner
configures the fresh protected branch before any candidate exercise:
strict up-to-date required checks; ordinary native CI pinned to observed
trusted Actions App ID; mach/trusted-evidence-head-v2 pinned to the exact
reviewed verifier App; exact required check set and no v1 trusted context;
independent review quorum, dismiss stale approvals, last-push approval,
no review bypass/dismissal restrictions, enforce admins, block creations,
no force push/deletion, branch not locked. Sole restricted merger App,
no users/teams. No repository or inherited rulesets, merge queue or
auto-merge; squash enabled. Do not give worker access until effective
protection confirmed. No interval with protection disabled on an active
test candidate.

If the provider needs a known check name to pin its App, bootstrap only
on a throwaway revision outside candidate histories, nonpassing state,
record exact check identity and source. Bootstrap is not evidence and
must never mark success. Confirm settings via scoped reader REST and
fixed read-only GraphQL, complete inventories and actual permission
observations. Require explicit absence of alternative protected writers
and bypasses; if plan/provider capabilities cannot enforce them, stop.
Pin the SHA-256 of the complete Mach canonicalEvidenceJson REST
protection response as implemented in P4d2c.2; independently review
before computing/pinning. No blind acceptance of changed digest,
including benign metadata churn. No weaken-to-pass.

## 4. Authority host and reviewed runner (offline preparation started)

See [P4d2c.5b1 preparation](head-bound-provisioning-preparation.md). No approved target or live stage dispatch yet.

Use the existing trusted InstaBox Linux host only if isolation and
operator custody remain acceptable. Do not mount candidate secrets or
share the host with worker. New canonical private authority directory
and repository-specific subdirectories: private bare Git objects,
staging, ledger (0700), separately held credential files and reviewed
pins (0600). Store operator audit/probe records and redacted evidence
outside the strict v2 ledger inventory, not as unrecognized ledger
files. One host and one canonical ledger per repository, durable local
filesystem with exclusive create and file/directory fsync. No snapshots
that can restore spent state. Check Node 22-compatible runtime, Bun
1.4.5, fixed trusted git/docker binaries, rootful Linux Docker isolation,
available disk, independently reviewed immutable image ID and clean
checkout pinned to the exact runner PR merged revision/tree. Do not
overwrite the old authority directory or its verifier-revision.

A subsequent reviewed implementation PR must add a separate v2-only
runner/config with explicit pinned target allowlist (no arbitrary URL,
candidate-selected authority, inferred repo IDs or generic merge command).
Use existing reviewed package APIs, no change to v1 runner, gate plans,
provider contracts or architecture rules; any new native architecture
declaration needs independent review. Separate read-only preflight,
verification-only, publish-only, revoke-only and explicitly approved
one-shot merge stages; no automatic publish-to-merge continuation.
Negative provider probes must be independently selected fixed-target
operations with permanent attempt marker before dispatch, isolated
case repo, exact expected HEAD, scoped actor and redacted evidence.
Never use a raw PUT as a fallback for controller failure. Runner must
ensure separate audit records cannot contaminate strict v2 ledger.

Pinned inputs must include new repo ID/name, ref, candidate PR/author/
reviewer IDs, base/head/tree and baseline tree, exact approved contract
and protected blob IDs, required plan from independent
requiredVerificationPlan({language:"go",preset:"backend"}), unchanged
ordinary CI workflow and gates, image ID, verifier revision/tree, key
fingerprint, full policy/protection digest, App/installation IDs and
permissions. Synthetic SHA is a fresh observation, not a fixed authority
identity; verify distinct SHA, exact ordered parents and tree. All
unknown pins remain blockers until independently observed and reviewed.

Mint short-lived repository-restricted App tokens, verify scope and
identity and revoke on completion; do not mint merger credential for
verification or publication-only stages. Persist independent expected
context returned by registration and signed evidence privately, not
derive expected context from candidate evidence. TTL selected/reviewed
within existing 1–3600000 ms bounds, enough for isolated gates and
operator checkpoints; no extending expiry or changing authority to make
a result pass. If expiry occurs, deny/reconcile, do not refresh spent
HEAD. Validate protection before each mutation and keep settings/
review/credential changes frozen except individually approved negative
case transitions outside any active controller attempt.

Stage C verifies invalid fixture: required build/test execute in real
Docker and known regression fails, no evidence. Valid fixture: all
required gates pass, exact expected tree and evidence signature verified.
A verification-only positive should use a separate HEAD from the
positive live publication/merge request; a fresh v2 challenge and
actual isolated execution are mandatory on that request. Preflight and
verification-only must perform no check or protected branch writes.
Do not synthesize a passing result for bootstrapping. Independently
review runner output and actual provider state before stages D/E.

## 5. Live acceptance matrix and experiment ordering

Use the [original VERIFY-016d matrix](github-disposable-proof.md) as
mandatory, not replaced by this plan. An SDK refusal is not an actual
provider denial. Conversely GitHub cannot bind all Mach context fields
and can accept neutral/skipped or stale HEAD success; never intentionally
send an authorized merger with a logically invalid successful check.
For those cases prove controller refusal and actual non-admin worker
denial, then exact revocation and separately approved provider denial
probe where applicable. Distinguish those observations in the record.

| Case family | Planned procedure / acceptance | Repository allocation |
| --- | --- | --- |
| Invalid gates/unsupported transition | Real isolated invalid candidate produces no signed evidence; registration/issuance rejects unsupported transition; no trusted success or merge. Actual non-bypassing provider denial on a reviewed invalid/missing-check candidate | Negative fixture; separate protected-write probe repo |
| Missing trusted check | Valid ordinary CI and exact independent approval, no trusted check on HEAD/current/known synthetic. Deliberate one-shot non-bypassing merger denial probe, unchanged base and open PR. HTTP status alone does not identify reason | Dedicated missing-check repo |
| Wrong-source check/status | Actually create same-name status/check under non-trusted scoped actor if permitted, observe source and inventory, require provider denial by non-bypassing merger while all other prerequisites satisfied. If creation itself denied, record separately; do not claim source-pinning proof from that alone | Dedicated source-spoof repo(s) |
| Neutral/skipped or prior synthetic-only success | Controller rejects actual nonpassing/wrong-revision signal. Probe worker denial, not authorized merger with a potentially provider-passing conclusion. Do not manufacture success with the trusted App to demonstrate this; only separately reviewed real fixture/probe with isolated source, no positive authorization. Block case if it cannot be constructed safely | Dedicated signal-conflict repo(s) |
| Worker protected push and merge with valid check | After genuine positive publication, independently observe non-admin worker identity, attempt one approved harmless fixture push/merge with expected HEAD, require actual provider rejection and unchanged tip/PR. Stop if either succeeds or is uncertain. Reobserve full valid authority and clean inventories before allowing positive path | Positive repo may be used only with explicit probe approval and settled denials |
| New HEAD / base movement | Separate controlled, reviewed fixture movement outside active merge attempt, verify old evidence/check cannot be used by controller; actual worker denial. Do not bypass restrictions to move base; use separately approved valid protected update or mark base-movement case blocked | Dedicated revision-change repos; no reuse after spent marker |
| Review withdrawal, expiry, key/contract rotation | Publish genuinely valid evidence then change one independent authority dimension between stages. Verify controller rejects; worker actual rejection even with old success, revoke exact claim to completed/failure; only after revocation, separately approved non-bypassing merger denial probe if other prerequisites allow. No deliberate authorized merger against stale success | Distinct HEAD/case repos as needed |
| Cross-PR same HEAD / new request | Observe actual second PR sharing revision if provider supports it; v2 registration/merge refuses context reuse, actual worker denial. Same-HEAD provider fallback is not PR-bound authority. Revoke exact check, no unauthorized merger probe with stale success | Dedicated replay repo |
| Concurrent merge, revocation, authority update | Exercise local lock with actual provider observations and independently controlled concurrent operations; no parallel authorized protected write or admin change. Authority freeze and local refusal distinct from provider enforcement; worker denial establishes external restriction. Do not simulate an unsafe provider race on positive repo | Dedicated concurrency repo |
| Uncertain write / crash / stale lock | Use separately reviewed controlled fault harness with real provider operation; persist attempt before dispatch, kill/lose response, disable merger, reconcile check/PR/base actual state. No automatic retry even if observed unchanged. Existing local SIGKILL fixture is not live proof. If unable to safely induce and observe uncertainty, mark blocked | Dedicated fault repo per uncertain write |
| Authorized exact merge | Full independent P4c isolation, registered fresh challenge, exact HEAD publication, confirmed ordinary CI and review, settled worker denials, full controller fresh validation and one expected-HEAD squash PUT. Independently verify merged PR, exact verified tree, single original base parent, protected tip, durable result and token cleanup | Untouched dedicated positive repo |

A deliberate raw provider denial probe is separate from the controller
and burns its approved experiment via a permanent external audit marker;
it must not be used to rearm or subsequently authorize that repository.
The only exception to spending the positive experiment is a separately
approved worker-only probe (no merger credential, settled unchanged
provider state), as above. Any unexpected protected write is an incident,
not a successful negative test. Any failure/timeout stops its case;
preserve all records and disable/revoke the relevant actor via operator
where appropriate, no rollback or retries. Continue unrelated cases
only after independent incident review and explicit approval.

## 6. Evidence envelope and exit criteria

For every case capture actual, redacted, time-stamped operator output
and independently observed provider state before/after (IDs and hashes,
not credentials). Proposed record fields:

- case ID, repository ID/name, actor identity/effective permission and
  credential scope observation; reviewer and exact review ID/HEAD
- verifier commit/tree, image ID, baseline/base ref, base/HEAD/tree,
  current and known synthetic SHA/parents/tree, approved protected blob
  IDs, contract/required-plan/protection digests, public key fingerprint
- isolated required gate IDs/status/exit codes and evidence issued flag,
  request/context digest, expiry and durable record names/hashes
- actual check ID, external ID, App ID, conclusion/status, HEAD,
  complete ordinary/trusted check and status inventory
- operation attempted (controller refusal vs real provider request),
  sanitized HTTP result or transport uncertainty, actual branch/PR state
  before/after, merged commit/tree/parents if any, revocation observation,
  temporary token revocation outcome, any incident/blocker
- evidence kind (fixture/local/provider), result (pass/fail/blocked/not
  run), independently reviewing identity and observation source.

No full acceptance until all original VERIFY-016d live cases are observed
with independent review. Positive exact merge alone is insufficient.
If GitHub continues to reject valid HEAD-bound merge, preserve and
reconcile; review provider source selection and possible Merge Queue
integration separately, no bypass or weaker gates. No production
unattended operation or P4 exit declaration based on CI alone.
Cleanup is separately authorized after preserving evidence: revoke
temporary credentials, disable experiment merger installations as
appropriate, preserve audit/ledger and archive disposable repos under
owner control. No deleting old evidence or spent markers.

## 7. Review checklist (all pending)

- [ ] Approve fresh disposable repository strategy and per-case isolation.
- [ ] Confirm independent non-admin worker, reviewer and configuration owner.
- [ ] Approve new scoped App installations and separate evidence key custody.
- [ ] Approve pinned runner/config and denial probe implementation scope.
- [ ] Independently verify exact runner CI/tree and concrete live pins.
- [ ] Review preflight/verification-only output; separately authorize probes.
- [ ] Separately approve exact positive merge after settled worker denials.
- [ ] Review full real evidence matrix; no production activation authorized.

Current blockers: concrete actor credentials/permissions,
fixture pins, independently reviewed v2 runner, protection snapshot or live
evidence. Existing v1 sandbox is spent and cannot be substituted. No live v2 verification, check publication or merge has been performed.
Only the new repository source baseline was seeded.

## Single implementation direction

After full v2 live acceptance and separately reviewed retirement, make the
HEAD-bound path the sole active verification pipeline. Version data
contracts as needed; do not maintain duplicate execution pipelines as a
product goal. Preserve historical v1 evidence/ledger and keep its existing
protections and implementation unchanged until that retirement decision.
No v1 migration or retirement in this preparation.
