# Architecture handbook

## Layer contracts

| Layer | Owns | Does not own |
|---|---|---|
| `app` | Composition, entrypoints, concrete dependency wiring | Business decisions |
| `modules` | Business capability, its public contract and internal persistence | Other modules' private state |
| `workflows` | Cross-capability sequencing through public contracts | Raw database access or internal operations |
| `platform` | Technical services, clocks, persistence infrastructure | Product policy |
| `kernel` | Small stable primitives | Feature helpers, infrastructure, domain-specific rules |

`index.ts` is a consumer entrypoint. `wiring.ts` is a separate composition entrypoint; callers receive a narrow `Orders` interface, not a store. The checkout workflow calls pricing and orders; neither module knows the other exists.

## Functional core and imperative shell

`domain/order.ts` models states as a discriminated union. `domain/state-machine.ts` returns decisions without I/O. Time is passed explicitly. `operations/` loads state, invokes pure logic and persists decisions through the store port. A compare-and-swap prevents stale writes. The adapter commits state and outbox event in the same synchronous critical section in the memory demo. For Postgres, implement the CAS and outbox insert in one transaction and verify with real integration tests; external delivery happens afterward with idempotency and retries. Do not put network calls in that transaction.

## Dependency direction

- Kernel -> kernel; platform -> kernel/platform.
- Domain -> own domain/kernel only. Ports -> own domain/ports/kernel.
- Operations -> own domain/ports/operations/contract/kernel.
- Adapters -> own domain/ports/adapters/kernel/platform.
- Workflows -> public module APIs, kernel and other workflows (acyclic).
- App -> public APIs, composition entrypoints, platform, workflows and kernel.
- Module-to-module dependencies are disabled in this starter. Add deliberate, enforced exceptions if justified.

The AST-based checker checks relative imports/exports, common dynamic imports, dependency cycles and selected side-effect patterns. It is intentionally conservative about external imports. Extend its allowlist before introducing libraries. This is a fitness function, not a sound purity proof or security sandbox; local aliases require an explicit tsconfig, and indirection, reflective JavaScript and intentional bypasses require stronger controls.

For an independent project, `bun run architect -- graph --root path/to/src --format mermaid` shows the resolved edges; `bun run architect -- explain ARCH-001` explains a diagnostic and how to address it. See the [Architect CLI contract](../specs/architect-core.md#graphs-and-diagnostic-explanations).

## Verification

`bun run test:architecture` uses isolated temporary source trees with explicit expected diagnostics and is a required verification gate. The application scan still defaults to `src`; an explicit fixture root does not change the application gate. These fixtures characterize the implemented rules, not sound purity or sandbox guarantees.

Co-located verification tests cover internal behavior and adapter contracts. Root acceptance tests observe public behavior through composition. `bun run verify` runs architecture checks, focused Biome lint, native TypeScript checking, Bun transpilation and the same test suite on Bun and Node 22. The checker uses the isolated TS6 compatibility API; application checking uses TS7 semantics. Bun-specific APIs are confined to development tooling. The manual clock makes time tests repeatable, but this is not a complete deterministic simulation scheduler or a formal verification system.

Protect specs, root acceptance tests, architecture checks and CI configuration with branch rules, independent reviewers and restricted worker permissions. GitHub Actions in the template runs checks; it does not configure those protections.

## Evolution

Start small: `pricing/index.ts` is enough for a pure operation. Split domain, operations, ports and adapters only when complexity warrants it. For critical distributed domains, add a deterministic simulator, fault injection, replay seeds, model checking and production observability. For Next.js use framework entrypoints in its required `app` directory and keep business modules framework-independent. For services add HTTP/worker adapters and persistence as needed.

## References

- John Ousterhout, *A Philosophy of Software Design* — information hiding and deep modules.
- Gary Bernhardt, *Boundaries* — functional core / imperative shell.
- https://openai.com/index/harness-engineering/ — agent-first engineering environment.
- https://apple.github.io/foundationdb/testing.html — deterministic simulation inspiration.
- https://github.com/github/spec-kit — spec-driven development inspiration.

Mạch is a synthesis, not an official implementation of these projects.
