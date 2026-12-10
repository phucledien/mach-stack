# Isolated generated project parity (P4b3)

Status: verified and merged for generated built-in offline profiles; see P4b3 evidence in ROADMAP.md. VERIFY-014c.

The existing offline Linux Docker boundary remains unchanged. P4b3 adds
two explicit independently selected execution profiles to
`runIsolatedRequiredGates`: typescript-backend-v1 and go-backend-v1.
Omitted profile retains plain-v1 (existing behavior); unknown profiles
fail closed. The independent caller supplies the unchanged complete
VERIFY-010 manifest and a reviewed local immutable image ID. Profiles
are not candidate-selectable and do not authorize dependencies or gates.

## TypeScript backend

The reviewed fixture recipe in
`languages/typescript/verification/isolated.Dockerfile` uses Node 22,
the CI's exact Bun 1.4.5 binary, and a trusted generator-produced exact
package.json and bun.lock. Acquire dependencies outside candidate execution
with frozen lockfile and lifecycle scripts disabled. Only the trusted
manifest/lock and Bun binary enter the image build context, not candidate
source. The local built image ID pins those inputs and installed dependencies.
Production image review, provenance and immutable distribution are separate
from this CI acquisition (base image tag is resolved at build time).

Before each gate, compare candidate package.json and bun.lock byte-for-byte
with the approved image files; reject mismatch or candidate node_modules.
The bootstrap links image-owned dependencies into the private writable
workspace; the dependency tree remains read-only in the image. No install,
registry request, writable cache mount or candidate dependency acquisition.
The current profile deliberately supports exact approved bytes, not arbitrary
existing applications or lockfile upgrades. An approved dependency update
still needs a newly reviewed image and evidence.

The existing test:node gate assumes dist produced by build in the sequential
local flow. Each isolated gate starts clean, so the fixed profile performs
`bun run build` before the unchanged `bun run test:node` argv, within the
same gate timeout, after dependency validation. Failure blocks the gate.
No cross-container artifacts or new gate exemptions. Other gates retain
their exact argv and order.

## Go backend

The native fixture image recipe uses Go 1.27.4 with no JavaScript dependency.
The profile uses the generated native workflow's CGO_ENABLED=0, GOWORK=off,
GOTOOLCHAIN=local and GOPROXY=off; caches are private under /tmp and GOENV
is disabled. No module downloads or dependency cache mount. Only the
standard-library generated backend is covered. The separate checkout Go
architecture proof remains required in existing CI; it is not a generated
native gate and is not claimed to run inside this image.

## Verification and limits

The additive mandatory Node 22 CI step builds fixture images outside the
candidate sandbox, records image IDs and runs generated TypeScript/Go
projects using independent required plans against exact committed snapshots.
Positive controls require all five TS and both Go gates. Negative controls
require compiler-legal architecture/invariant failures, Go behavioral
failure, ownership denial and approved-but-image-mismatched dependency
inputs to fail. Preserve existing Docker security fixture and all native,
compiler, architecture, packaging and compatibility checks.

The result records the selected profile and image ID as diagnostics for
future P4c evidence; not an attestation. Independent authority must protect
all executable inputs and supply a complete manifest; containers are not
proof of semantic correctness. Linux offline built-in fixture scope only.
No external registry at verification time, no new privileges, no network
or service dependencies, no local fallback. Community capabilities need
reviewed execution contracts rather than expanding these profiles implicitly.
