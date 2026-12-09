# ADR 0006 — Linux isolated gate execution

Status: proposed for review in P4b2.
Date: 2026-12-09

Use a dedicated Verify native adapter and an independently operated local
Linux Docker Engine. An exact native import declaration permits only
node:child_process, node:crypto, node:fs and node:path. No changes to role
rules, cross-package imports, legacy execution, required plans or receipts.

Use a local content-addressed image ID, never pull during verification.
Create one new container per gate, copy the staged read-only candidate
tree into bounded tmpfs, run literal argv with a fixed bootstrap, and
observe exit and cleanup from the host. Nonroot numeric identity, no
capabilities, no-new-privileges, daemon default seccomp, read-only root,
private IPC, no network, bounded CPU/memory/PIDs/output/time. Do not
mount verifier code, credentials, object store, Docker socket or host
dependency caches. No candidate configuration controls Docker arguments.

The authority controls the complete required manifest (P3a or independently
reviewed equivalent), image contents, host, Docker binary/daemon and staged
workspace. Docker is not a VM or proof against kernel/daemon compromise.
Only the offline execution profile is in scope; no claim that a hostile
test itself proves a requirement, or that Docker isolation authorizes merge.
Real generated language images and offline dependency provisioning require
reviewed follow-up before full isolated parity. Future capabilities must
contribute independently approved recipes and execution requirements; no
implicit network, mount or privilege expansion.
