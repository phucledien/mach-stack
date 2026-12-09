# Mach self-architecture

Status: F1 merged after [full CI](https://github.com/phucledien/mach-stack/actions/runs/48222839226). F2a merged after [full CI](https://github.com/phucledien/mach-stack/actions/runs/48223423423). F2b merged after [full CI](https://github.com/phucledien/mach-stack/actions/runs/48224864617). F2c merged after [full CI](https://github.com/phucledien/mach-stack/actions/runs/48225475361). G1 merged after [full CI](https://github.com/phucledien/mach-stack/actions/runs/48226125108). G2 merged after [full CI](https://github.com/phucledien/mach-stack/actions/runs/48227531152). Foundation A–G complete at main 0b73132; P1 Shared Policy Protocol is next.

SELF-001: Discover all authored .ts sources recursively under packages/*/src and languages/*/adapter. Each must be classified by the independently reviewed version 1 policy, using exact file roles for unstructured packages or structural roles for opted-in packages. Stale policy entries, missing source roots, symlinks within the inventory, unsupported JS/TS variants and non-wrapper .mjs fail closed. Compatibility wrappers may only import or re-export a single inventoried .ts file in the same directory or a descendant (no parent traversal). Test, example and build/benchmark bootstrap scripts outside this scope are not checked here.

SELF-002: Classify each source as core, native, composition or entry. Core may depend only on core; native on core/native; composition on core/native/composition; entry on core/native/composition. No other source imports entrypoints. Each cross-package or cross-language dependency must also match an exact reviewed source/target pair. The initial policy records existing shared interfaces and composition seams, not published package exports. Public API facades and physical layout are introduced incrementally in F2.

SELF-003: Reuse the existing TS observer and evaluation engine. Require literal import resolution, reject unreviewed external imports, unresolved source and computed imports, detect dependency cycles, and apply existing purity heuristics to all core files. Known JSON imports must resolve to the expected regular local file; Node and third-party imports are individually reviewed. Core can import reviewed JSON and Ajv for schema validation, not native Node APIs. No external allowance suppresses a resolved inventoried source dependency.

SELF-004: Run `bun run architecture:self` in root verification on the Node matrix, retaining existing gates and generated/packed parity. Tests include real repository coverage and isolated negative fixtures. No baseline suppressions. Core generation receives the registry via its typed port rather than importing the composition catalog directly.

## Trust and limits

This is static dependency checking, not semantic purity proof, a sandbox, or tamper-proof authorization. A contributor able to change the checker, policy, tests or CI can attempt to weaken it. Independently reviewed policy and repository protection are required before treating it as an unattended merge guard. Exact file roles and cross-import pairs deliberately make adding/moving files a reviewed architecture change. F2 should simplify the policy with cohesive boundaries and explicit public APIs without weakening its guarantees.

## F2a — Verify structural boundaries

SELF-005: A package explicitly listed in `structured` classifies files by the following directory or entrypoint rules. Unknown layouts fail closed; explicit file rules cannot override structural roles. New files in recognized zones require no individual role registration. External imports still need exact reviewed allowances, and cross-package edges still need exact source/target approval. A cross-package edge into a structured package can only target its pure `index.ts`.

| Zone | Same-package allowed targets |
| --- | --- |
| domain | domain |
| ports | domain, ports |
| operations | domain, ports, operations |
| adapters | domain, ports, operations, adapters |
| index.ts | domain, ports |
| wiring.ts | domain, ports, operations, adapters, index.ts |
| cli.ts, entrypoints/*.ts | index.ts, wiring.ts |

The first structured package is Mach Verify. `index.ts` exposes the pure gate-manifest contract and domain types, `wiring.ts` exposes configured Node operations to the CLI; legacy .mjs entrypoints remain thin re-exports. Package-name aliases and publication/export maps remain consolidation work; current internal source imports use explicit relative entrypoints. Other packages retain exact-file rules until migrated. The checker still uses heuristics rather than proving purity or preventing malicious changes to trusted policy.

## F2b — Create and Preset SDK

SELF-006: Preset SDK is a small pure package: domain contains manifest validation, resolution, preset composition, registry algorithms and their shared types. Its public source API is `src/index.ts`; it does not import concrete planners or perform native I/O. Create owns the single reviewed built-in catalog in `src/wiring.ts`. Both Go and TypeScript planners consume the SDK index. Create splits pure path rules, injected generation contracts, operations and native asset/filesystem adapters; its CLI depends on wiring only. Compatibility .mjs entrypoints and the packaged generator remain supported. All three structured packages use SELF-005 without expanding the allowed zone matrix. External imports remain exact, and cross-package access into SDK is through its index only. Package-name exports are not introduced in this slice.

## F2c — Architect and Spec

SELF-007: Architect and Spec opt into SELF-005. Architect's public source index exposes pure architecture types, finding construction and the declarative layer evaluator; language observers consume only this index. Go provides its own native digest rather than importing Architect's private Node adapter. Architect's domain is independent of native compiler and language observers. The main CLI and self-check entrypoint use wiring; the Go CLI has a separately reviewed direct Go adapter edge, so it need not load the TypeScript compiler. The entrypoints directory classifies one-level TS files as CLI entrypoints, never importable by domain, ports, operations, adapters or wiring. Spec contains pure validation and mapping plus a bounded native document reader and CLI composition. Generated TS backends carry the same reviewed domain and native checker modules in their structured layout, with only the three exact cross-tree import paths rewritten. Public generated checker command and existing .mjs compatibility entrypoints remain supported. All five tooling packages now opt into structural policy in this candidate; language adapters remain individually reviewed. Package-name export maps and independent repository protection are not introduced here.

## G1 — Workspace export boundaries

SELF-008: Each of the five private tooling packages declares explicit package exports; no wildcard or private source path export. The pure facade is the root export for Verify, Preset SDK, Spec and Create, and the `/core` subpath for Architect. The legacy Architect root export continues to provide the native checker. Create and Verify expose explicit `/node` facades for configured operations. Authored cross-package consumers of pure APIs use package names, not deep source paths. Node's package export resolution rejects private named imports; the existing self-policy still checks resolved file edges, including relative-path bypass attempts. These mechanisms are not a security sandbox. Workspace dependencies are recorded in the frozen lock. Generated TS checker rewrites the two pure Architect alias imports to its local index; generated application dependencies stay independent.

The canonical strict tooling compiler configuration is `tsconfig.tooling.json`, with glob coverage for every package src and language adapter plus compile fixtures; `tsconfig.presets.json` remains a compatibility configuration extending it. Existing application tsconfig stays standalone and separate, because emitted applications must not depend on this repository.

## G2 — Foundation exit coverage

SELF-009: `policies/self/compatibility-v1.json` records exact compatibility exports and targets, reviewed bootstrap exceptions and non-test fixture exceptions. The repository audit rejects unreviewed JavaScript outside designated test paths, stale compatibility entries, changed wrapper bodies and missing targets. It also checks canonical compiler inclusion of every tracked or non-ignored non-application TypeScript source. Source-owned application files retain independent typechecking and verification. This complements, not replaces, SELF-001 through SELF-008. Bootstrap and test code are not covered by the structural dependency graph. Do not classify implementation as test or bootstrap merely to evade a gate.
