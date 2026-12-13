# P4d2c.5b3b — Inactive provider probe and merge wiring

VERIFY-016d implementation candidate; no actual live experiment authorized.
Both compiled target allowlists remain empty. No command-line override.
PR #77 verified and merged at 3baf4086cb26459773ca44388dbe065ddd22dd75.

## Positive path

Separate compiled stage approvals for preflight, verify, publish, worker-probe,
merge and revoke. Verify/publish/merge never auto-continue. No v1 fallback.
New provider-read publication inspection reuses the same locked full
publication/claim/evidence/protection/review/inventory revalidation as the
one-shot core merge. It can append synthetic observation history, not write
provider checks or a merge-attempt marker.

Worker-probe requires genuine current successful v2 publication. Mint
exact scoped verifier and worker credentials, distinct from reader. For each
operation, independently refresh exact authority before and after and
persist exclusive attempt before dispatch. PATCH protected main to the
exact fast-forward candidate HEAD (force false); PUT expected-HEAD squash
merge as worker. Only settled denial HTTP 403/405/409/422, actual unchanged
base/open PR and current exact publication qualifies. Rate-limit/auth
responses, any success, transport loss or changed state stop the experiment.
HTTP status does not establish precise rejection reason. No retry.
Proof binds exact target, request, context, check ID, base, HEAD and tree,
both denial statuses and confirmed cleanup of both temporary tokens.
Merge stage requires independently compiled approval and exact proof before
minting merger token; refresh again and call only the existing one-shot
merge controller. Core preserves permanent repository-wide attempt and
checks exact parent/tree/tip. Revocation remains separate cleanup.

## Dedicated negative probes

No negative repository is currently approved. Missing-check and wrong-source
check cases require individually reviewed distinct repository ID/name,
baseline, candidate HEAD/tree/PR/author/reviewer, canonical protection
digest, complete known synthetic history, unchanged independent reviews,
ordinary CI success and scoped App permissions. Wrong-source probe accepts
only a separately approved existing exact nontrusted-source successful
check on candidate HEAD; does not create spoof or use trusted verifier to
manufacture success. Missing-check demands no v2 signal on any observed SHA.
Both reject v1 and conflicting required statuses. Separate repository-wide
audit attempt before mint/dispatch; one raw expected-HEAD denial PUT using
non-bypassing merger (never a fallback from controller failure). Reobserve
state and revoke tokens before writing settled proof. No use of positive
repo or v1 repo. Unknown synthetic regeneration stops instead of skipping
inventory. Wrong-source status creation and other live matrix cases need
their own reviewed fixtures/approval. Never use authorized merger against
a real stale, neutral or skipped trusted signal.

## Remaining constraints

No live candidate, image/key/runner pins, privileged actor custody freeze,
negative repo IDs or spoof actor approved. The dedicated App worker is a
separate non-admin machine actor, not evidence of human collaborator denial.
Actual human worker test and full remaining VERIFY-016d matrix stay open.
Owner must independently approve actor boundary and concrete case allocation;
no weakening of gates/protection or ledger reset. Reused private keys can
mint across their installed repo set; actual worker code never runs on the
authority host. No activation, successful publication or live merge here.
