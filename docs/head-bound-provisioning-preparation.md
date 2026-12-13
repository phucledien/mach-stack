# P4d2c.5b1 — Offline provisioning preparation

Status: deployment plan approved by project owner; concrete configuration
NOT approved, live stages disabled. PR #72 verified CI 48963807619
(3/3), tested HEAD c2e18c0ae157da8df6b1634d7f87bd8292284de6,
merged 6fdbbdbd3f4b3062452ce61daa7f72a7dbab6d86, exact tree
f93f3b3fa0ae7afc20b3496551bd6529d64ef7f7.

This slice adds a separate offline preparation entrypoint, not a complete
operator, and a concrete source seed inventory. No live provider endpoint,
credential loading, mutation stage, generic target or activation. Do not
use the spent v1 ledger or credential files. The historical public v1
source was inspected via GitHub read-only API: baseline tree
754d05b32882e86637fa3d406d408f74c3d73604 contains 12 regular source blobs;
positive and negative trees differ only in the reviewed quote logic.
The new repository has a fresh README root and a separate baseline commit
with exactly that tree; this avoids importing old history and accommodates
the connector's required initialization. Candidate commits/PR identities
must be fresh. Historical
commit and tree IDs are source references, not live v2 authority pins.

## Preparation entrypoint

```sh
node scripts/sandbox-v2-operator.ts plan
```

Outputs blocked status, proposed case repository names, seed references
and unresolved pins. No environment secrets or provider reads.
Optional inspect-seed mode takes a separate canonical private mode-0700
non-shallow bare Linux copy of the public seed. It reads fixed Git object
identities with /usr/bin/git, checks the complete baseline blob/mode
inventory, and returns a redacted result. It does not create or fetch the
copy or modify the old authority. Use only independently obtained public
source objects. This check is not a candidate verification or live
preflight. All live stage names fail before I/O.

## Owner provisioning packet (partially executed)

Use the approved deployment plan. First repository: fomodoro/mach-sandbox-v2-positive, public organization
repo ID 1493816260. The owner created it; the connector observed it empty
and seeded exact reviewed content on 2026-12-12. Fresh root
5e912f2c9cb3212ac6602077871ee0a0c125fc45 contains README only; exact
baseline b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5 with tree
754d05b32882e86637fa3d406d408f74c3d73604 was independently verified on
main. Main is currently unprotected. No worker grants or live exercises.
Owner must review effective classic protection and sole App restriction. Seed source before worker access;
no candidate exercise while unprotected. Do not enable the v2 context or
grant worker permissions until concrete settings reviewed and explicitly
authorized. Keep v1 unchanged. Proposed other case repo names from plan
output are planning labels, not approved target allowlist. Confirm actual
number and names per negative case before provisioning.

Return only nonsecret concrete pins for review:

| Field | Required value (currently pending) |
| --- | --- |
| New repo name, immutable ID, default/base ref | Observed: fomodoro/mach-sandbox-v2-positive, 1493816260, main |
| Baseline commit and tree | Observed: b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5; 754d05b32882e86637fa3d406d408f74c3d73604 |
| Valid and invalid candidate PR/author/head/tree | Fresh identities; compare exact quote-only change |
| Owner, non-admin worker, independent reviewer | Distinct actual actors, effective permissions/team scope |
| Verifier and merger App/installation IDs | Existing separate App IDs 6170607 and 6170959 proposed for reuse; exact installation/repository scope pending review |
| Ordinary required check name/source | Actual Actions App identity |
| Proposed protection settings | Exact mandatory checks, review and writer restrictions; no bypass |
| Protection digest | Compute from actual full canonical REST snapshot only after approved configuration |
| Image ID, evidence public key fingerprint | Independently reviewed; no key/token contents |
| Runner revision/tree and contract/plan digests | Verified final runner, not this prep-only revision |

Connector has no App-installation write operation. Owner scope review
and concrete actor/protection pins remain blockers. No App or permission
change has been made. Reuse existing App identities and InstaBox only
after verifying installation repository selection, unchanged permission
sets, exact single-target minted token scope, independent custody and
fresh separate v2 ledger/evidence key. Prefer no new App unless scope or
custody cannot be established. The old v1 repository remains unchanged.
Do not send PEMs, PATs or tokens to chat. A separate reviewed runner/config
PR must hardcode the actual target allowlist, implement independent
credential mint/cleanup, read-only preflight, isolated verification,
publication-only and revocation-only stages, and separately authorized
one-shot merge/negative probes with immutable audit records. No arbitrary
URL, target from candidate input or auto continuation.

Do not mark P4d2c.5b complete from this preparation. Subsequent PRs must
establish reviewed concrete pins and executable stage implementations with
full CI before any live verification, and explicit further approval before
provider writes. No protection changes or activation here.

## Credential setup continuation (preflight passed)

See [credential preflight and nonpassing bootstrap](head-bound-credential-preflight.md). PR #75 merged and operator-reported credential preflight exit 0 confirms all three scoped tokens revoked. Owner-approved nonpassing bootstrap completed, exit 0; GitHub independently confirms check 150958757521 from verifier App 6170607, completed/failure on the pinned throwaway commit. Both setup commands are spent; preserve the audit. Protection and full live proof still pending. Setup-only commands remain distinct from disabled candidate live stages. No trusted success, activation or merge has been performed.

## Protection snapshot observed

**Classic protection configured and reviewed (2026-12-13):** owner created the main rule; independent GitHub branch read confirms protected baseline b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5, exact required sources verify/App 15368 and mach/trusted-evidence-head-v2/App 6170607, enforcement everyone, zero PRs/rulesets, squash enabled and auto-merge disabled. Operator supplied complete scoped-reader REST protection snapshot and digest `21017494bb15ab951fa1249ce8d69c187c06fcce7d911b02a0e94dc41b3a8ded`; independent canonical SHA-256 recomputation from the supplied snapshot matched. Snapshot satisfies current v2 protection validator: strict checks, sole listed merger App 6170959, no users/teams, 1 approval, stale dismissal and last-push approval enabled, no review bypass/dismissal allowances present, enforce admins/block creations enabled, force pushes/deletion/lock disabled. Full protection API unavailable to connector (403); distinguish operator snapshot from independent branch read. Digest is an observed configuration pin for subsequent review, not an activated runtime target. Reviewer hnat1504 still effective read; independent human reviewer ID/write permission, privileged actor custody, full fixed GraphQL/settings read and live worker denial remain open. No candidate runner activation or live merge.
