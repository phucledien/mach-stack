# ADR 0002: Bun-first, runtime-agnostic toolchain

Status: accepted direction; implementation candidate pending verification.

Use Bun 1.4.5 for dependency management, native TS checking, unbundled builds and the development test loop. Pin TypeScript 7.0.2 as the standalone compiler/editor version; keep @typescript/typescript6 6.0.2 strictly for the existing AST checker until the native API is suitable. Biome 2.6.10 starts with a small explicit lint policy and opt-in formatting.

Preserve strict tsconfig settings, source layout, existing assertions and Node 22 execution. Bun builds emit individual ESM files rather than bundling away module boundaries. Type checking is separate and mandatory before emit. Run the same built-artifact tests with both Bun and Node. Do not use Bun-only APIs in application core code.

Pin stable tool versions, commit the real generated lockfile, use frozen installs, and require clean CI before merge. Do not infer faster project-level feedback without measurements. Compare cold and warm installs, typechecks, builds and tests against the previous baseline. Introduce wider lint policies, property-testing dependencies and workspace migration separately, with verification.

References: https://bun.com/docs/runtime/check and https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/
