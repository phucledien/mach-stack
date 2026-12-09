# ADR 0004 — Doctor native probe boundary

Status: proposed in P2b candidate; review with implementation.

## Decision

Keep native version comparison and readiness decisions in the pure Preset SDK. Create's existing composition root owns the built-in language registry and injects the native probe through a dedicated Node adapter. The checkout-local Doctor entrypoint depends only on wiring. Do not give the SDK native I/O, add a new package or duplicate the catalog.

The exact new self-architecture declaration permits only node:child_process, node:fs, node:os, node:path in packages/create-mach/src/adapters/node/doctor.ts and one type-only edge to the existing pure Preset SDK index. Existing roles, zone matrix, native permissions for other files and required gates stay unchanged. No dependency or lock change.

The native probe only launches three reviewed version commands from absolute external PATH locations, with fixed argv, neutral scratch cwd, bounded time/output and allowlisted child environment. Before Go starts, Doctor seeds the isolated telemetry mode file to `off` rather than relying on the read-only GOTELEMETRY value. Scratch cleanup has bounded retries and persistent errors fail closed. It does not execute arbitrary gate manifests or project scripts. The pre-existing generic Verify tool probe is intentionally not reused because it accepts configured argv and project cwd. External installed executables and host are trusted assumptions, not a security sandbox. Linux CI and fixed toolchain contracts are the initial evidence; Windows is unsupported and macOS is unverified.

P3 and P4 must separately bind execution and required gate selection to independently reviewed configuration. A passing Doctor report does not certify build/test success.
