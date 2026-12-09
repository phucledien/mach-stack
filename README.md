<p align="center"><img src="docs/assets/banner.svg" alt="Mạch — correctness by construction" width="100%" /></p>

<p align="center">
  <img alt="TypeScript 7.0" src="https://img.shields.io/badge/TypeScript-7.0-3178C6?logo=typescript&logoColor=white" />
  <img alt="Node 22+" src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white" />
  <img alt="Architecture" src="https://img.shields.io/badge/architecture-domain--first-168678" />
  <img alt="License MIT" src="https://img.shields.io/badge/license-MIT-lightgrey" />
</p>

# Mạch / Mach

**An agent-native engineering stack designed for correctness across languages.**

TypeScript is the primary reference implementation. Go has a native backend generator and a limited architecture/verification proof; Rust and Swift are planned, not supported. See [roadmap](ROADMAP.md) and [polyglot ADR](docs/adr/0003-polyglot-monorepo.md).

Mạch means a circuit or flow in Vietnamese. The idea is simple: make correct code easy to write and incorrect code mechanically detectable. It is a starter repository, not a runtime framework. You own the code.

[Quick start](#quick-start) · [Architecture](#architecture) · [Example](#example) · [Verification](#verification) · [Agent workflow](#agent-workflow)

## Why Mạch?

| Instead of | Prefer |
|---|---|
| Global technical layers | Deep business modules |
| Prompts as the only guardrail | Compiler, architecture checks and tests |
| Optional fields for every state | Discriminated unions and transitions |
| Side effects mixed with decisions | Functional core / imperative shell |
| Agent claims of completion | Reproducible verification evidence |

## Quick start

Requires Bun 1.4.5 and Node.js 22+ (production-runtime compatibility checks).

```sh
bun install --frozen-lockfile
bun run verify
bun run demo
```

`make verify` and `make demo` are optional aliases. Runtime dependencies: none. The example places an order, cancels it and prints the resulting outbox events.

To start a standalone project, see [Mach Create](specs/backend-generation.md).
TypeScript is the default; `--lang go` generates a backend with native
`go build` / `go test` CI and no Node or Bun dependency in the Go project.

## Languages and repository layout

| Language | Current support | Native project toolchain |
|---|---|---|
| TypeScript | Reference app, backend generation, architecture and verification | Bun / Node |
| Go | Backend generation, package dependency proof, native build/test gates | Go |
| Rust / Swift | Planned | Cargo / SwiftPM |

```sh
# From a Mạch checkout, generate a Go service in a new directory.
node packages/create-mach/src/cli.mjs quote-api --preset backend --lang go
cd quote-api
go build -buildvcs=false ./...
go test -buildvcs=false ./...
go run -buildvcs=false ./cmd/server
```

Shared tooling lives in `packages/`; planners and language assets live in `languages/`; standalone reference applications live in `examples/<language>/`. See [Go reference](examples/go/backend/README.md) and [adapter contract](specs/language-adapters.md). The generated Go CI currently runs native build/test; the separate checkout-local Architect/Verify commands still require Node. Checkout-local unified commands are available via `node scripts/mach.ts --help` (or `bun run mach --help`), including Go dev, Architect and Spec dispatch. Standalone distribution remains a roadmap item. See [VERIFY-011](specs/verify-runner.md#unified-checkout-execution-p3b1) and [VERIFY-012](specs/verify-runner.md#unified-checkout-command-lifecycle-p3b2).

## Architecture

```mermaid
flowchart TD
    A[App / composition] --> W[Workflows]
    A --> WI[Module wiring]
    W --> API[Module public APIs]
    WI --> OP[Operations]
    API -. contract .-> OP
    OP --> D[Pure domain]
    OP --> P[Ports]
    AD[Adapters] --> P
    WI --> AD
    AD --> PL[Platform]
    D --> K[Kernel]
    PL --> K
```

Solid arrows show selected dependencies; the dotted arrow connects the public contract to its implementation conceptually. See the [full dependency rules](docs/architecture.md).

```text
examples/typescript/ecommerce/src/           # reference application
├── app/                         # composition + entrypoints
│   ├── composition.ts
│   └── entrypoints/cli.ts
├── modules/                     # business capabilities
│   ├── pricing/index.ts         # deliberately small module
│   └── orders/
│       ├── index.ts             # consumer API
│       ├── contract.ts          # public behavior
│       ├── wiring.ts            # composition only
│       ├── orders.ts            # facade implementation
│       ├── domain/              # pure types, transitions, invariants
│       ├── operations/          # imperative shell
│       ├── ports/               # storage contract
│       ├── adapters/memory/     # concrete storage
│       └── verification/        # module tests
├── workflows/checkout/          # cross-module orchestration
├── platform/runtime/            # real and manual clocks
└── kernel/                      # money and Result primitives

specs/                           # requirement IDs and acceptance contracts
examples/typescript/ecommerce/verification/acceptance/  # system-level example checks
examples/typescript/ecommerce/scripts/                  # example build and architecture check
harness/                         # task contract template
.github/workflows/               # CI
```

| Layer | Purpose | Example |
|---|---|---|
| App | Wire concrete implementations, expose entrypoints | `compose()` |
| Modules | Own behavior, state and persistence boundaries | Orders, Pricing |
| Workflows | Coordinate modules through narrow contracts | Checkout |
| Platform | Provide replaceable technical services | Clock |
| Kernel | Keep shared primitives minimal and stable | Cents, Result |

Inside a deep module, the public API hides state transitions, persistence and concurrency handling. Avoid private imports. Only the composition root may use `wiring.ts`.

## Example

```ts
import { compose } from './examples/typescript/ecommerce/dist/app/composition.js';
import { orderId } from './examples/typescript/ecommerce/dist/modules/orders/index.js';
import { cents } from './examples/typescript/ecommerce/dist/kernel/money.js';
import { checkout } from './examples/typescript/ecommerce/dist/workflows/checkout/index.js';

const { orders } = compose();
const id = orderId('example-001');
await checkout(orders, id, cents(1299n), 2);
await orders.cancel(id);
```

The domain represents pending and cancelled orders as different types. Pure decisions accept explicit time and produce a new state and an event. The shell persists them using an optimistic version check. Concurrent losers do not append duplicate events. Checkout uses integer minor units, not floating-point money.

```mermaid
stateDiagram-v2
    [*] --> Pending: place
    Pending --> Cancelled: cancel
    Cancelled --> [*]
```

The in-memory store demonstrates the CAS/outbox contract within one process. Real database durability, payment processing, message delivery, crash recovery and distributed simulation are intentionally out of scope.

## Verification

See the [checkout-local Mach Verify MVP evidence](docs/verify-mvp-evidence.md) for the generated TypeScript and reference Go workflows, tested failure cases, and release limits.

| Check | What it covers |
|---|---|
| `bun run typecheck` | Bun native TypeScript check, strict typed states |
| `bun run architecture` | Dependency graph, private imports, selected impurity patterns |
| `bun run test` | Bun test: domain, generated cases, adapter contract, concurrent acceptance tests |
| `bun run verify` | Architecture + lint + typecheck + Bun build + Bun and Node test suites |

`bun run lint` is an initial focused Biome gate; `bun run format` is opt-in until a formatting baseline is reviewed. The native TypeScript 7 compiler is pinned separately from the TS6 compatibility API used by the AST checker. `bun run build` checks types before emitting unbundled Node-compatible ESM, preserving the existing test import paths. A committed `bun.lock` and a clean CI run are required before declaring the migration verified.

`bun run test:architecture` runs isolated positive and negative checker fixtures without changing application source; it is included in `bun run verify`. See [toolchain benchmark methodology](docs/benchmarks/toolchain.md).

The architecture checker is an extensible AST-based fitness function, not a security boundary or a formal proof. The manual clock supports reproducible time tests; a full deterministic simulator would also control scheduling and I/O. See [architecture handbook](docs/architecture.md) and [orders specification](specs/orders.md).

## Agent workflow

```mermaid
flowchart LR
    A[Intent + spec] --> B[Task contract]
    B --> C[Implement]
    C --> D[Mechanical verification]
    D -->|Fail| C
    D -->|Pass| E[Independent review]
    E --> F[Merge]
```

1. Define the requirement and acceptance criteria before implementation.
2. Scope a task to a module; use [task template](harness/task-template.yml).
3. Implement through public contracts and typed transitions.
4. Run verification and retain evidence. Fix failures without weakening checks.
5. Review semantics and high-risk changes independently. Protect policy and acceptance tests with repository settings.

[AGENTS.md](AGENTS.md) is a short entrypoint for any coding agent. No model-specific runtime is required. No autonomous orchestrator is included.

## Grow with complexity

Start with a small module like Pricing. Add domain types, operations, ports and adapters only when a real need arises. Add property-based frameworks, real database contract tests, mutation tests, model checking, deterministic simulation and deployment safeguards selectively. See [ADR 0001](docs/adr/0001-domain-first.md).

## License

MIT. Mạch is a reference architecture and educational starter; validate security, persistence and operational requirements before production use.
