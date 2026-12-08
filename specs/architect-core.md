# Mach Architect core

- ARCH-001: Use one checker from the example, the standalone CLI, and the generated backend. Preserve the existing starter rules and negative fixtures.
- ARCH-002: Check an explicit TypeScript source root, not only the repository checkout. Return a deterministic graph and diagnostics in JSON or the existing text form. Exit 1 for policy violations and 2 for usage or input errors.

`bun run architect -- check --root /path/to/project/src --format json`

This is the v0.3 extraction slice, not its exit gate. It applies the starter's existing layer rules and conservative import handling. Compiler-aware aliases, declarative policies, stable diagnostic IDs/locations, reviewed baselines, and Mermaid/DOT exports remain open. The example and generated backend use the same core.
