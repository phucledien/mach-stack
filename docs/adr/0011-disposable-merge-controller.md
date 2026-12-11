# ADR 0011 — Disposable one-shot merge controller

Status: candidate for review in P4d2b2.

Preserve native import allowlists and existing required verification.
Use existing provider transport, key validation and durable repository
lock. Read check runs with the dedicated Checks credential; use reader
for other observations. Merge only through separate operator-held
credential and explicit disposable mode. Reconstruct eligibility from
durable consumed/registration/claim state and current signed context,
never accept a published check ID as a bearer token. Require exact
source-pinned required checks, sole merger App restrictions, no admin
bypass, no auto-merge and no active rulesets in this narrow classic
protection profile. Ordinary CI may be on HEAD if absent on synthetic
merge; trusted check must be unique on the exact synthetic merge SHA.

One permanent per-repository attempt record is persisted immediately
before a single synchronous squash merge PUT with expected HEAD.
No retry, no automatic rearm; post-read exact merged PR, base parent,
tree and branch tip. Any ambiguous result blocks further attempts on
that ledger, requires operator reconciliation and is not a passing proof.
The same lock serializes publication, revocation and merge. Authority
and settings changes must also be excluded operationally during the
attempt; not a provider-side CAS. GitHub admins/configuration owners
and independently usable merge credentials remain trusted; verify actual
non-admin worker rejection, not just settings. No production activation.
