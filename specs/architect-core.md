# Mach Architect core

- ARCH-001: Use one checker from the example, the standalone CLI, and the generated backend. Preserve the existing starter rules and negative fixtures.
- ARCH-002: Check an explicit TypeScript source root, not only the repository checkout. Return a deterministic graph and diagnostics in JSON or the existing text form. Exit 1 for policy violations and 2 for usage or input errors.

`bun run architect -- check --root /path/to/project/src --format json`

This is the v0.3 extraction slice, not its exit gate. It applies the starter's existing layer rules and conservative import handling. Declarative policies and reviewed baselines remain open. The example and generated backend use the same core.

- ARCH-003: With an explicit `--tsconfig`, use compiler module resolution for source edges, including aliases and type-only import/export declarations. An alias cannot bypass the layer policy. Imports outside the scanned file inventory still fail.
- ARCH-004: Include stable diagnostic codes and source positions in JSON where an AST location exists. Preserve the previous human-readable text messages.

The current scanner considers `.ts` files under the explicit source root. It conservatively includes type-only edges in policy and cycle checks; it does not infer runtime reachability. Without `--tsconfig`, the original relative-import mode remains the default. Run `explain` to look up the policy and remediation for a diagnostic code.

## Graphs and diagnostic explanations

- ARCH-005: Export the same resolved source graph as JSON, Mermaid or DOT. Include isolated files and keep identifiers and edge order deterministic. Render path labels as data, not graph syntax.
- ARCH-006: Explain each built-in diagnostic code with a policy reference and remediation hint, independent of a project checkout. Keep existing `check` output compatible.

```sh
bun run architect -- graph --root examples/ecommerce/src --format mermaid
bun run architect -- graph --root examples/ecommerce/src --format dot
bun run architect -- explain ARCH-001
```

Graph defaults to JSON (`files` and `edges` only), writes the graph to stdout, and reports violations on stderr with exit 1. Bad input exits 2 without graph output. Forbidden but resolved edges remain visible; unresolved targets are diagnosed, not drawn. Both renderers use synthetic IDs; Mermaid percent-encodes non-ASCII and punctuation outside its safe label alphabet. Paths and IDs are stable for the same file inventory, not across arbitrary additions.

## Scan scope

Only `.ts` files in the source root participate in the graph. Compiler resolution requires an explicit `--tsconfig`; only resolved imports within the source inventory can become edges. Static imports, exports and literal dynamic imports are scanned. Import-equals and computed imports receive diagnostics. Type-only dependencies count for policy and cycle checks. The impurity checks flag selected syntax patterns; they cannot prove purity.
