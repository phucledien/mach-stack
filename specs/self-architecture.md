# Mach self-architecture — F1

Status: implementation candidate; full CI required.

SELF-001: Discover all authored .ts sources recursively under packages/*/src and languages/*/adapter. Each must be classified in the independently reviewed version 1 policy. Stale policy entries, missing source roots, symlinks within the inventory, unsupported JS/TS variants and non-wrapper .mjs fail closed. Compatibility wrappers may only import or re-export a single inventoried sibling .ts file. Test, example and build/benchmark bootstrap scripts outside this scope are not checked here.

SELF-002: Classify each source as core, native, composition or entry. Core may depend only on core; native on core/native; composition on core/native/composition; entry on core/native/composition. No other source imports entrypoints. Each cross-package or cross-language dependency must also match an exact reviewed source/target pair. The initial policy records existing shared interfaces and composition seams, not published package exports. Public API facades and physical layout are F2.

SELF-003: Reuse the existing TS observer and evaluation engine. Require literal import resolution, reject unreviewed external imports, unresolved source and computed imports, detect dependency cycles, and apply existing purity heuristics to all core files. Known JSON imports must resolve to the expected regular local file; Node and third-party imports are individually reviewed. Core can import reviewed JSON and Ajv for schema validation, not native Node APIs. No external allowance suppresses a resolved inventoried source dependency.

SELF-004: Run `bun run architecture:self` in root verification on the Node matrix, retaining existing gates and generated/packed parity. Tests include real repository coverage and isolated negative fixtures. No baseline suppressions. Core generation receives the registry via its typed port rather than importing the composition catalog directly.

## Trust and limits

This is static dependency checking, not semantic purity proof, a sandbox, or tamper-proof authorization. A contributor able to change the checker, policy, tests or CI can attempt to weaken it. Independently reviewed policy and repository protection are required before treating it as an unattended merge guard. Exact file roles and cross-import pairs deliberately make adding/moving files a reviewed architecture change. F2 should simplify the policy with cohesive boundaries and explicit public APIs without weakening its guarantees.
