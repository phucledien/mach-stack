# ADR 0003 — Polyglot monorepo and native toolchains

Status: accepted direction; implementation and CI evidence tracked in ROADMAP.md.
Date: 2026-12-09

## Context

Mạch began as a TypeScript reference architecture. The repository now has a built-in Go backend planner and a Go package-graph proof. Keeping those implementations inside TypeScript generator/architect directories obscures ownership and makes adding languages harder.

## Decision

Keep one repository. Shared orchestration stays in packages (TypeScript/Node/Bun for development); language planners, native observation adapters and assets live under languages/<language>. Standalone reference apps live under examples/<language>. Protocols and policies have explicit shared ownership. Use native package managers and compilers, not a universal application runtime. Cross-language interaction is through explicit data contracts; the future external adapter boundary is versioned JSON over subprocess stdin/stdout, with bounded output, timeouts and fail-closed errors.

Existing public package names, CLI entrypoints, root scripts and generated files stay compatible during the physical move. The TypeScript scanner and policy evaluator currently share one module; extraction is a separate tested change, not an unverified rewrite. The Go analyzer currently invokes go list from Node and covers local package edges only. Native Go CI is separate from the richer checkout proof.

Use independent language release versions only once compatibility and distribution are defined. The current built-in catalog is pinned and local. Do not introduce remote executable plugins or empty Rust/Swift skeletons.

## CI and developer workflow

Full TypeScript and Go jobs remain required for shared changes. An affected planner may later skip genuinely unrelated checks only with dependency-aware selection and fail-closed fallback; releases run full supported combinations. Generated projects invoke native commands and use explicit pinned Mach development tools where required. A future standalone CLI must avoid a Node/Bun install requirement for non-JS application users.

## Alternatives

Separate repositories complicate atomic contract and fixture changes. A single universal build tool adds complexity without current demand. Rewriting the core in Go/Rust would discard proven work without resolving the contract problem.

## Consequences

Cross-language contracts and conformance become first-class. Native analyzers can improve independently. The shared TypeScript scanner must still be split, capability manifests unified, generated CI hardened, and distribution solved. No claim of formal purity, complete Go enforcement, or Rust/Swift support. The full CI matrix must pass before the migration is considered verified.
