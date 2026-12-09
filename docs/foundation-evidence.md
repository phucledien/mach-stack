# Foundation verification record

Verified revision: [172f997](https://github.com/phucledien/mach-stack/commit/172f997f43bc34cf7094994d4441ea196fd9b8af), merged PR #2, December 8, 2026.

[Verify run 48087816736](https://github.com/phucledien/mach-stack/actions/runs/48087816736) completed successfully on Node 22 and 24. Both jobs passed frozen Bun install, compiler version check, compatibility typecheck, full verify, Node demo, Bun demo and committed lockfile check. Verify includes 19 architecture fixture cases. The [benchmark report](benchmarks/toolchain.md) records a separate measured comparison and limitations.

| Implemented and exercised | Not demonstrated |
|---|---|
| Typed order transitions, explicit time, in-memory CAS/outbox | Durable database transactions, delivery, recovery |
| Architecture AST checks and negative fixtures | Sound purity proof, sandbox, complete dynamic import coverage |
| Bun-first build, compiler checks, Bun and Node tests | All possible environments or applications |
| Agent task template and acceptance checks | Autonomous orchestration or configured repository protection |
| Manual clock | Full deterministic scheduling or distributed fault simulation |

The technical foundation exit gate passed for the cited revision; expanded lint/format enforcement still needs a separate reviewed baseline and policy change. This record is not evidence for future commits. Each candidate must pass its own CI.


## Polyglot foundation exit

The verified baseline for the consolidated package interfaces is main revision [b7efa19](https://github.com/phucledien/mach-stack/commit/b7efa197682bee1e10a7ef5aa2c02e74d5d89350), squash-merged PR #40. [Verify run 48226125108](https://github.com/phucledien/mach-stack/actions/runs/48226125108) passed Node 22, Node 24 and Go compatibility. The merged source tree matches the tested PR tree. G1 evidence is superseded for the foundation exit by [PR #41 CI 48227531152](https://github.com/phucledien/mach-stack/actions/runs/48227531152): all three jobs passed; both Node lanes built and checksum-verified Create archives and uploaded artifacts. Squash-merged main [0b73132](https://github.com/phucledien/mach-stack/commit/0b73132a168722803844c887df7171e3719fdae3) has the exact tested source tree. A–G foundation scope is complete.

| Exit criterion | Verification |
| --- | --- |
| Strict typed tooling and native boundaries | Dual compiler gate; explicit Node platform declarations |
| Structural architecture and named APIs | Self-architecture, real graph assertions, export-boundary and negative fixtures |
| Portable generation | TS and Go generated fixtures, frozen TS install, native Go build/test, packed Create parity |
| Reviewed JavaScript compatibility | G2 verified: exact wrapper export/target inventory, reviewed bootstrap and test exceptions |
| Complete tooling compiler inventory | G2 verified: compare repository non-application TS files against canonical compiler inventory |
| Inspectable Create distribution | G2 verified: build archive, exact packed file inventory, no runtime dependencies, SHA-256, Git revision and tool versions; offline install and generator parity |
| CI evidence | G2 verified: checksum-verified Create archive and manifest uploaded on both Node lanes |

### Reproduce the G2 distribution

From a clean checkout with the pinned toolchain:

```sh
bun install --frozen-lockfile
bun run verify
bun run package:create /tmp/mach-create-release --require-clean
cd /tmp/mach-create-release
sha256sum --check SHA256SUMS
```

Choose a new output directory outside the checkout. The output is an npm-installable Create tarball, `manifest.json`, and `SHA256SUMS`. The manifest identifies the source revision, whether the worktree was dirty at either boundary, archive size/hash, packed files and tool versions. CI requires clean state and verifies the checksum before upload. Local dirty builds without the flag are explicitly marked dirty. The packaging command rejects existing output directories. The existing offline install/parity test now consumes this distribution. These are integrity and reproducibility inputs, not a signature, authenticated provenance, protection against a malicious checkout, or proof of byte-for-byte reproducible builds across environments.

### Explicitly deferred

The full standalone Mach executable (all commands, without Node/Bun on generated non-JS projects), signed release provenance, external package publication, independent verification policy protection and OS/architecture release matrix remain product/release work. The Bun-specific packager, historical benchmark and source-owned example build/launch scripts remain reviewed JavaScript exceptions. Tests remain JavaScript harnesses. G2 adds a typed distribution bootstrap and includes it in the canonical tooling typecheck. No claim is made that Go purity or all possible side effects are checked. G2 CI is verified on the revision above; later changes require their own verification.
