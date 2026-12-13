# P4d2c.5b2 — Credential preflight and nonpassing bootstrap

Status: PR #75 verified and merged; live credential preflight passed (operator-reported), nonpassing bootstrap completed and independently observed. No activation. Scope is
only repository fomodoro/mach-sandbox-v2-positive, ID 1493816260.
Baseline b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5, tree
754d05b32882e86637fa3d406d408f74c3d73604. Independently observed throwaway
branch mach-v2-bootstrap at f5ec3d72cda1814c6578ff6b4c2b599d71be9f1d,
same tree, sole parent baseline. Never use the bootstrap branch as a PR
candidate or parent of a candidate. Check 150958757521 observed completed/failure from App 6170607.

The owner screenshots show both existing Apps installed on the two
selected sandbox repositories only, with unchanged permission types.
Worker identity initially owner-reported. Subsequent InstaBox preflight
reports exact authenticated installation IDs, permissions, single-repo
scope and confirmed token revocation for all three roles. Connector cannot
independently inspect private installation tokens.

| Role | App ID | Installation ID | Exact permissions |
| --- | --- | --- | --- |
| verifier | 6170607 | 191740991 | checks write, metadata read |
| merger | 6170959 | 191749604 | contents write, pull_requests read, metadata read |
| worker | 6191018 | 192262859 | contents write, pull_requests write, metadata read |

Use trusted non-root Linux, clean independently reviewed checkout,
new private authority directory named mach-sandbox-v2-authority outside
checkout, audit and ledger mode 0700, empty ledger. Do not copy the old
ledger or overwrite v1 authority. Put verifier.pem, merger.pem and
worker.pem in this private directory mode 0600; reuse existing verifier
and merger keys only on trusted host. Worker key is held here by the
operator for credential preflight only, never run worker/candidate code
on this host or expose the other keys to it. Generate the worker key
in GitHub App settings and transfer it privately, never paste to chat.
For bootstrap use a separate new repo-scoped read-only PAT (Administration,
Contents, Pull requests, Commit statuses and Metadata read), reader.token
mode 0600. Scope/custody of the reader credential remains independently
reviewed; the script cannot prove PAT permissions by token string alone.
Set verifier-revision and verifier-tree files (0600) to exact independently
verified merged runner revision/tree after CI and review.

Historical command (already completed successfully; do NOT rerun):

```sh
node scripts/sandbox-v2-operator.ts credential-preflight "$AUTH"
```

Only mints and revokes short-lived tokens, sequentially, with exact
repository_ids [1493816260] and exact role-specific permission subset.
Verify installed App ID/installation ID, selected repository mode,
unsuspended, complete exact permission set, minted permissions and
single-repository inventory, then confirm DELETE /installation/token
204. Do not persist tokens or log provider bodies. Permanent credential-preflight-attempt.json is written before minting;
failed/uncertain runs require independent reconciliation. Successful audit
record credential-preflight.json binds current reviewed revision/tree.
No worker push, PR write, check creation, branch change or merge.
Unknown mint response or failed cleanup stops; independently reconcile,
do not blindly retry. Reused App private keys can mint tokens for both
selected repositories: the custody boundary remains essential.

Historical command, already completed successfully (do NOT rerun). It ran on the unchanged reviewed runner at 77718648f759cb7a63c27ce4d05964144e30c720
(tree 90db3e770d35788d23eb460ed6502cc28823590d); do not update to a later
documentation revision or regenerate pins to reconstruct setup evidence:

```sh
node scripts/sandbox-v2-operator.ts bootstrap-check "$AUTH"
```

Requires exact preflight audit record, unchanged baseline, exactly main
and pinned throwaway branch, no PRs/rulesets, main still unprotected,
exact throwaway commit parent/tree, empty v2 ledger, no prior attempt,
and fresh verifier scoped token. Verify no existing same-name check;
write durable exclusive bootstrap-attempt.json in audit (NOT ledger)
before POST. Create exactly one completed/failure check with fixed name
mach/trusted-evidence-head-v2, external ID mach:bootstrap:v2:<fixed SHA>,
exact throwaway SHA and verifier source. Confirm returned check identity,
exact GET and full inventory, unchanged baseline and branches, temporary
token revoked. Record bootstrap-proof.json only after these observations.
No success check, evidence issuance, registration, merge or protection
write. No retry after attempt, even on provider failure. If response or
revocation uncertain, preserve audit and independently reconcile.

Keep all candidate live stages disabled. The owner must subsequently
review actual source pinning, full classic protection including the
administrator/Maintain trusted-custody assumption, independent human
reviewer access, real worker denial, ordinary CI, and concrete runner
pins. This is not full VERIFY-016d or approval to save branch protection.
No production changes. Do not authorize a live merge.

## Actual bootstrap result (2026-12-13)

**Nonpassing v2 bootstrap completed and independently observed (2026-12-13):** InstaBox at PR #75 reviewed revision reports exit 0, `evidenceIssued=false`, `baseUnchanged=true`, `mergeAttempted=false`, `verifierTokenRevoked=true`. GitHub inventory on exact throwaway HEAD `f5ec3d72cda1814c6578ff6b4c2b599d71be9f1d` confirms unique [check 150958757521](https://github.com/fomodoro/mach-sandbox-v2-positive/runs/150958757521), name `mach/trusted-evidence-head-v2`, App 6170607, external ID `mach:bootstrap:v2:f5ec3d72cda1814c6578ff6b4c2b599d71be9f1d`, completed/failure, alongside ordinary `verify` check 150951650261/App 15368 completed/success. V2 main remains `b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5`, exact baseline tree, unprotected; only main and bootstrap branch, no PRs/rulesets. V1 baseline and required sources unchanged. Reader reads succeeded per operator, full PAT scope/custody not independently proven. Source identity probe only, not signed evidence or provider enforcement. Preserve audit, do not rerun either setup command. Next: separately review exact classic protection with both source-pinned checks, independent reviewer write permission and admin/Maintain custody; no configuration activation or merge approved.

## Protection snapshot review

**Classic protection configured and reviewed (2026-12-13):** owner created the main rule; independent GitHub branch read confirms protected baseline b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5, exact required sources verify/App 15368 and mach/trusted-evidence-head-v2/App 6170607, enforcement everyone, zero PRs/rulesets, squash enabled and auto-merge disabled. Operator supplied complete scoped-reader REST protection snapshot and digest `21017494bb15ab951fa1249ce8d69c187c06fcce7d911b02a0e94dc41b3a8ded`; independent canonical SHA-256 recomputation from the supplied snapshot matched. Snapshot satisfies current v2 protection validator: strict checks, sole listed merger App 6170959, no users/teams, 1 approval, stale dismissal and last-push approval enabled, no review bypass/dismissal allowances present, enforce admins/block creations enabled, force pushes/deletion/lock disabled. Full protection API unavailable to connector (403); distinguish operator snapshot from independent branch read. Digest is an observed configuration pin for subsequent review, not an activated runtime target. Reviewer hnat1504 still effective read; independent human reviewer ID/write permission, privileged actor custody, full fixed GraphQL/settings read and live worker denial remain open. No candidate runner activation or live merge.
