# Agent entrypoint

## Getting started

1. Read [ROADMAP.md](ROADMAP.md#current-state-and-next-task), the single source of truth for milestone status, verification evidence and the next task. Inspect current main and open pull requests before editing.
2. Read the [polyglot ADR](docs/adr/0003-polyglot-monorepo.md), [language contract](specs/language-adapters.md), [README](README.md), [architecture handbook](docs/architecture.md), relevant specifications in [specs/](specs/) and applicable ADRs. Identify requirement IDs and affected modules before implementation.
3. Implement the requested task or first incomplete roadmap milestone within its acceptance criteria. Avoid broad foundation refactors unless a concrete product blocker is demonstrated.
4. Run all required verification gates; report actual evidence and unresolved risks. Update ROADMAP.md and relevant evidence records when project status changes. Merge only the verified head.

Keep milestone names, completion status and next-task details in ROADMAP.md, not in AGENTS.md.

## Engineering constraints

- Write new core/tooling logic in strict TypeScript; use explicit types at contracts and unknown at JSON boundaries. No blanket any or @ts-nocheck. Preserve native Node type stripping and generated-project compatibility; run bun run typecheck:tooling. Migrate remaining JS core in reviewed subsystem slices, keeping thin bootstrap scripts where needed.
- Keep language-specific changes in `languages/<language>/` and `examples/<language>/`; shared packages own orchestration, policy and evidence. Read the closest `AGENTS.md`. Do not force Bun or TypeScript dependencies into generated Go applications.
- Install: `bun install --frozen-lockfile`. Verify: `bun run verify`. Demo: `bun run demo`.
- Use Bun 1.4.5 and exact dependency versions. Use `bun install --frozen-lockfile` in CI and clean environments. Preserve Node 22 compatibility; do not introduce Bun-specific APIs in portable application code.
- Run `bun run architecture:self` for tooling changes. Every authored tooling TS file needs a reviewed role in `policies/self/tooling-v1.json`, either by exact file or an opted-in structured package zone. Native imports and cross-package dependencies remain explicit. For structured tooling packages, use named public workspace imports for cross-package consumers (`@mach-stack/verify`, `@mach-stack/preset-sdk`, `@mach-stack/architect/core`); they resolve to the pure `src/index.ts`. Do not import package internals by relative path or private package subpath. The legacy `@mach-stack/architect` checker API is retained for standalone/reference-app compatibility. Use local `wiring.ts` for CLI composition where needed; `entrypoints/*.ts` are CLI entrypoints and must not be imported by implementation layers. The concrete language catalog belongs to Create wiring, never the pure SDK. Treat policy and cross-import changes as separate reviewed architecture decisions; do not edit the policy or wrapper rules merely to pass CI. See [self-architecture](specs/self-architecture.md).
- Use public module entrypoints; `wiring.ts` is composition-only. Keep domain code pure, preserve typed transitions and storage contracts.
- Do not weaken requirements, acceptance tests, architecture checker or CI policy to make a task pass. A legitimate spec change requires explicit approval and a separate reviewed change.
- Report changed files, requirement IDs, command output and unresolved risks. Do not claim checks passed without execution.
- Prefer existing patterns; grow module structure only when needed. See `harness/task-template.yml`.

For Go proof changes also run `node --test verification/go-proof/*.test.mjs` with the Go version pinned in `examples/go/backend/go.mod`, and the mixed native and strict profile commands in `.github/workflows/verify.yml`. Shared changes require both CI paths; native Go tests alone do not establish Mach conformance.

These instructions are guidance, not a security boundary. Configure independent CI and repository protection before unattended agent use.

- Foundation compatibility is reviewed in `policies/self/compatibility-v1.json`. Do not add JavaScript implementation or silently change wrapper exports. `bun run test:packages` checks the inventory and canonical compiler coverage. Build Create distribution with `bun run package:create <new-output-directory> --require-clean` (use an output outside the checkout for clean builds); it emits an npm archive, manifest and SHA256SUMS. This is not a published package or signed provenance.
