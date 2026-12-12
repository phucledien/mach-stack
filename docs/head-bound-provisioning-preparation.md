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
The new repository should use a fresh root commit with exactly that
baseline tree and fresh candidate commits/PR identities. Historical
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

## Owner provisioning packet (not executed)

Use the approved deployment plan. Proposed first repository:
fomodoro/mach-sandbox-v2-positive; create empty public organization repo
only after confirming that the org supports exact classic protection and
owner can configure sole App restriction. Seed source before worker access;
no candidate exercise while unprotected. Do not enable the v2 context or
grant worker permissions until concrete settings reviewed and explicitly
authorized. Keep v1 unchanged. Proposed other case repo names from plan
output are planning labels, not approved target allowlist. Confirm actual
number and names per negative case before provisioning.

Return only nonsecret concrete pins for review:

| Field | Required value (currently pending) |
| --- | --- |
| New repo name, immutable ID, default/base ref | Fresh org repo, not old ID 1492922059 |
| Baseline commit and tree | Fresh commit; exact reviewed seed tree |
| Valid and invalid candidate PR/author/head/tree | Fresh identities; compare exact quote-only change |
| Owner, non-admin worker, independent reviewer | Distinct actual actors, effective permissions/team scope |
| Verifier and merger App/installation IDs | New scoped identities; exact permissions per plan |
| Ordinary required check name/source | Actual Actions App identity |
| Proposed protection settings | Exact mandatory checks, review and writer restrictions; no bypass |
| Protection digest | Compute from actual full canonical REST snapshot only after approved configuration |
| Image ID, evidence public key fingerprint | Independently reviewed; no key/token contents |
| Runner revision/tree and contract/plan digests | Verified final runner, not this prep-only revision |

Connector has no repository-creation or App-installation write operation.
Owner provisioning remains a blocker; no repository or App was created.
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
