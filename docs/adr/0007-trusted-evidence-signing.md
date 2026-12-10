# ADR 0007 — Trusted evidence signing boundary

Status: proposed for review in P4c.

Use Ed25519 with a dedicated Verify native adapter. Permit only node:crypto
for key identity, SHA-256 and signing/verification. Pure contract validation,
canonical encoding and expected-payload construction remain in domain;
the native issuer calls the existing isolated runner directly. Do not add
a public signer that accepts worker-provided reports. No new dependencies,
role relaxations, cross-package imports or legacy receipt changes.

An independent authority supplies expected project, full Git revisions/tree,
verifier revision, one request challenge, approved active/target contracts,
approval records, complete gate manifest, execution image/profile and trusted
key. The key fingerprint is SHA-256 of DER SPKI. A domain-separated canonical
payload is signed only after every gate passes and cleanup succeeds. The
consumer reconstructs the expected payload from its own context and pinned
public key and verifies the signature. No candidate-selected keys or
receipt-only trust. A request challenge binds a verification attempt; durable
single-use and freshness enforcement belongs to P4d.

P4c supports only identical active and target contract digests with null
transition. Conservatively block all ownership-protected edits in signed
ordinary verification until independently reviewed transition support.
This restriction does not change local/P4a authorization behavior. Signed
evidence is not proof of semantic correctness, trusted deployment or
permission to merge; protected key custody, authority, inputs and independent
GitHub enforcement remain required.
