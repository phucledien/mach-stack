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
