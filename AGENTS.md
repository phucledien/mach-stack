# Agent entrypoint

Read [README](README.md), [architecture](docs/architecture.md) and the relevant [spec](specs/orders.md). For an implementation task, identify requirement IDs and affected module before editing.

- Install: `bun install`. Verify: `bun run verify`. Demo: `bun run demo`.
- Use Bun 1.4.5 and exact dependency versions. Once `bun.lock` is committed, use `bun install --frozen-lockfile` in CI and clean environments. Preserve Node 22 compatibility; do not introduce Bun-specific APIs in portable application code.
- Use public module entrypoints; `wiring.ts` is composition-only. Keep domain code pure, preserve typed transitions and storage contracts.
- Do not weaken requirements, acceptance tests, architecture checker or CI policy to make a task pass. A legitimate spec change requires explicit approval and a separate reviewed change.
- Report changed files, requirement IDs, command output and unresolved risks. Do not claim checks passed without execution.
- Prefer existing patterns; grow module structure only when needed. See `harness/task-template.yml`.

These instructions are guidance, not a security boundary. Configure independent CI and repository protection before unattended agent use.
