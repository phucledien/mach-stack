# Mach Verify v0.4: candidate evidence

**Status:** checkout-local MVP. This is not a registry or stable CLI release.

Verified on 2026-12-08 UTC from source commit
[`326647903e84dafdcd263556b467d0c5cf2d9c62`](https://github.com/phucledien/mach-stack/commit/326647903e84dafdcd263556b467d0c5cf2d9c62).
[Main CI run 48175362390](https://github.com/phucledien/mach-stack/actions/runs/48175362390)
passed `verify (22)`, `verify (24)`, and `verify-go-proof`. The separate local
smoke covered Node v24.22.3, Bun 1.4.5, and Go 1.27.4 on Linux amd64.

## Generated TypeScript backend outside the repository

After a frozen install in the source checkout, run its
`packages/create-mach/src/cli.mjs` via `node --experimental-strip-types` from
a temporary parent directory with `receipt-backend --preset backend`.
In the generated directory run `bun install --frozen-lockfile` and
`bun run demo`, then initialize Git and commit the generated files.

Use a trusted version-1 Verify manifest with these literal commands (all
`cwd: "."`, `timeoutMs: 120000`), stored outside the generated checkout.
Run the [checkout-local Verify CLI](../specs/verify-runner.md) with
`--root . --gates <manifest> --expected-head <full-commit>`, redirect to an
external file, then validate it with `--check-receipt <file>`.

| Gate ID | Command | Clean baseline | Negative control |
|---|---|---|---|
| `typescript` | `bun run typecheck:tsc` | pass | pass |
| `architecture` | `bun run architecture` | pass | **fail** |
| `bun-tests` | `bun run test` | pass | pass |
| `node-tests` | `bun run test:node` | pass | pass |

Local fixture IDs (not remote commits): baseline
`dce6a405f22774af0813e2d5eef16d191e53642b`, negative control
`228de399188a8fd926db72d4a72bad9ccb99ac0f`. The negative commit added
a type-only dependency from Orders domain to the runtime Clock:
`import type { Clock } from "../../../platform/runtime/clock.js";`,
used by an exported type alias. The compiler and tests still passed, but
Architect rejected the dependency. The worktree was clean at receipt time for both revisions. Verify issued and revalidated the 4-gate baseline receipt; the negative
run exited 1, and revalidation rejected it (exit 2). The baseline receipt was
also rejected against the newer, clean negative revision.

## Reference Go proof and current boundaries

The source checkout's `strict` profile passed TypeScript typecheck, Go build,
Go tests and Go architecture. The revision-bound receipt validated using
`verification/verify/profile-gates.json`,
`verification/verify/profile-requirements.json`, and the explicit Node/Go
version probes in `verification/verify/tool-versions.json`. The separate
`node --test verification/go-proof/*.test.mjs` negative fixture confirms Go
build and tests can pass while the same architecture rule rejects an import.

- Verified: trusted JSON gate plan, bounded output and timeouts, cancellation,
  explicit profiles, checkout-local receipts, optional file and tool
  observations and [local-only changed-scope feedback](../specs/verify-local-scope.md).
- Not automatic: the generated TypeScript sample needed an external Verify
  manifest and the source checkout's Verify entrypoint. The currently reviewed
  example profiles are not generated from preset manifests. At the recorded verification revision, Go was a checked-in
  reference module; Go generation was added subsequently (CREATE-011).
- Not shipped: a public unified `mach` CLI, release distribution, signed
  attestations, integrated property/security/mutation/formal gates, or a stable
  public verifier protocol. The receipt does not grant approval or replace
  independent CI/branch protection. File and tool observations are bounded
  snapshots, not proof a tool consumed an input or produced an artifact.
