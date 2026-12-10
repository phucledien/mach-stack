# Isolated gate execution (P4b2)

Status: verified and merged for the offline fixture scope; see P4b2 evidence in ROADMAP.md. VERIFY-014b.
See [ADR 0006](../docs/adr/0006-isolated-gate-execution.md),
[VERIFY-014a](trusted-candidate-snapshot.md) and VERIFY-010.

`runIsolatedRequiredGates(request)` is a separate configured Verify Node
API, not a replacement for the checkout-local runner. An independent caller
supplies the complete required manifest from its trusted selection (for
built-ins, `requiredVerificationPlan(selection).manifest`), SnapshotRequest
with authority approvals, absolute trusted Docker binary and local reviewed
image ID (sha256:64 lowercase hex). No candidate plan/manifest, partial
scope, profile downgrade, local fallback, automatic pull or arbitrary
container arguments. The API does not authenticate the authority or derive
the language selection itself. P5 uses the same approved manifest boundary.

The verifier stages the exact candidate with VERIFY-014a, returning denied
without invoking Docker when ownership is denied. A Linux nonroot host
identity and independently managed local rootful Docker Engine at
unix:///var/run/docker.sock are prerequisites. Docker CLI uses a fresh
private config directory, explicit environment and absolute binary.
Inspect the exact local image ID; reject non-Linux images and image-declared
volumes. The image, Docker daemon/configuration, host and repository are
trusted inputs. Images must be reviewed for tools, environment, contents,
and absence of credentials; identity alone does not establish trust.

Each gate gets a fresh container, no reuse of candidate state across gates.
Read-only snapshot is the only application mount, copied to private
512 MiB tmpfs; another 512 MiB tmpfs holds temporary/cache data. The image
root is read-only, network none, private IPC, all capabilities dropped,
no-new-privileges, nonroot numeric UID/GID matching the staging owner,
default daemon seccomp, init/reaping, no healthcheck, no restart,
2 CPUs, 2 GiB memory including swap, 128 PIDs, 1024 open files, no core
dumps. No host verifier, Git objects, credentials, daemon socket or
dependency cache mount. Host variables are not inherited. Fixed bootstrap
copies snapshot, changes to literal reviewed cwd, and execs literal argv;
no candidate shell interpolation by the host. Image must provide /bin/sh,
cp and the reviewed gate tools. Gate commands can run candidate code inside
the container. Candidate output is bounded diagnostic data, never parsed
as authority, a receipt, or a successful result.

Docker creation, exit observation and removal run outside the candidate.
Each required gate is executed even after an ordinary failure. A passing
result requires observed exited state, zero exit, no OOM/runtime error,
matching attach status and successful removal. Timeouts, output overflow,
unconfirmed exit, missing images, Docker errors or cleanup failures
are nonpassing; no fallback. Container removal is attempted even after
uncertain creation; infrastructure owners must reconcile any orphaned
containers on a failed daemon. The staging and Docker config directories
are removed on completion/failure. Existing local cancellation and receipt
semantics are unchanged; this synchronous API has gate timeouts but no
external cancellation contract. A result binds tree, ownership and image
for diagnostics, not signed/independent evidence or merge eligibility.

Acceptance: pure argument tests under existing test:verify plus real
Docker fixture under an additive CI step (no skip on missing Docker).
Prove denial-before-execution, literal args, protected host sentinel and
host environment inaccessible, read-only snapshot/root, writable private
scratch, fresh per-gate state, no network, failed/timeout/output-overflow
nonpassing, cleanup. CI fixture image may be acquired explicitly outside
the verifier and resolved to a local ID; that is not a reviewed production
toolchain image. Linux offline fixtures only. Real generated TS/Go gate
parity with independently provisioned dependencies is a remaining P4b
task. No infrastructure-dependent capability support claimed. Containers
share the host kernel; this is not a guarantee against kernel or daemon
vulnerabilities, malicious trusted image, hostile daemon configuration,
or compromised verifier. Separate independent workflow and repository
protection are still required.
