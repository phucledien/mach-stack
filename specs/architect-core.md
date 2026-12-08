# Mach Architect core

- ARCH-001: Use one checker from the example, the standalone CLI, and the generated backend. Preserve the existing starter rules and negative fixtures.
- ARCH-002: Check an explicit TypeScript source root, not only the repository checkout. Return a deterministic graph and diagnostics in JSON or the existing text form. Exit 1 for policy violations and 2 for usage or input errors.

`bun run architect -- check --root /path/to/project/src --format json`

This is the v0.3 extraction slice, not its exit gate. It applies the starter's existing layer rules and conservative import handling. Compiler-aware aliases, declarative policies, stable diagnostic IDs/locations, reviewed baselines, and Mermaid/DOT exports remain open. The example and generated backend use the same core.

- ARCH-003: With an explicit `--tsconfig`, use compiler module resolution for source edges, including aliases and type-only import/export declarations. An alias cannot bypass the layer policy. Imports outside the scanned file inventory still fail.
- ARCH-004: Include stable diagnostic codes and source positions in JSON where an AST location exists. Preserve the previous human-readable text messages.

The current scanner considers `.ts` files under the explicit source root. It conservatively includes type-only edges in policy and cycle checks; it does not infer runtime reachability. Without `--tsconfig`, the original relative-import mode remains the default. Policy configuration, Markdown remediation, and reviewed baselines are not implemented in this slice.
