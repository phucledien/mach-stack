# Mach Architect core

- ARCH-001: Use one checker from the example, the standalone CLI, and the generated backend. Preserve the existing starter rules and negative fixtures.
- ARCH-002: Check an explicit TypeScript source root, not only the repository checkout. Return a deterministic graph and diagnostics in JSON or the existing text form. Exit 1 for policy violations and 2 for usage or input errors.

`bun run architect -- check --root /path/to/project/src --format json`

This is the v0.3 extraction slice, not its exit gate. It applies the starter's existing layer rules and conservative import handling. The example and generated backend use the same core.

- ARCH-003: With an explicit `--tsconfig`, use compiler module resolution for source edges, including aliases and type-only import/export declarations. An alias cannot bypass the layer policy. Imports outside the scanned file inventory still fail.
- ARCH-004: Include stable diagnostic codes and source positions in JSON where an AST location exists. Preserve the previous human-readable text messages.

The current scanner considers `.ts` files under the explicit source root. It conservatively includes type-only edges in policy and cycle checks; it does not infer runtime reachability. Without `--tsconfig`, the original relative-import mode remains the default. Run `explain` to look up the policy and remediation for a diagnostic code.

## Graphs and diagnostic explanations

- ARCH-005: Export the same resolved source graph as JSON, Mermaid or DOT. Include isolated files and keep identifiers and edge order deterministic. Render path labels as data, not graph syntax.
- ARCH-006: Explain each built-in diagnostic code with a policy reference and remediation hint, independent of a project checkout. Keep existing `check` output compatible.

```sh
bun run architect -- graph --root examples/typescript/ecommerce/src --format mermaid
bun run architect -- graph --root examples/typescript/ecommerce/src --format dot
bun run architect -- explain ARCH-001
```

Graph defaults to JSON (`files` and `edges` only), writes the graph to stdout, and reports violations on stderr with exit 1. Bad input exits 2 without graph output. Forbidden but resolved edges remain visible; unresolved targets are diagnosed, not drawn. Both renderers use synthetic IDs; Mermaid percent-encodes non-ASCII and punctuation outside its safe label alphabet. Paths and IDs are stable for the same file inventory, not across arbitrary additions.

## Scan scope

Only `.ts` files in the source root participate in the graph. Compiler resolution requires an explicit `--tsconfig`; only resolved imports within the source inventory can become edges. Static imports, exports and literal dynamic imports are scanned. Import-equals and computed imports receive diagnostics. Type-only dependencies count for policy and cycle checks. The impurity checks flag selected syntax patterns; they cannot prove purity.

## Declarative layer policy

ARCH-007: An existing project can opt in to a versioned JSON layer policy with
`--policy path/to/mach.architect.json`. Without this flag the built-in starter
policy is unchanged. No config is discovered or executed implicitly.

```json
{
  "version": 1,
  "layers": [
    { "name": "ui", "roots": ["screens"] },
    { "name": "business", "roots": ["rules", "models"], "pure": true }
  ],
  "allow": [
    { "from": "ui", "to": "business" },
    { "from": "business", "to": "business" }
  ]
}
```

```sh
bun run architect -- check --root ../existing-app/src --policy ../existing-app/mach.architect.json
```

- Roots are literal, case-sensitive directory prefixes relative to `--root`, not
  the policy file. Each slash-separated segment uses letters, numbers, underscores,
  dashes or dots, and cannot start with a dot. Roots cannot overlap, repeat, or
  differ only by case. A file outside all layer roots fails with `ARCH-007`, even
  if it has no imports. Layer IDs are lowercase ASCII and start with a letter.
- Only the explicitly allowed directed layer pairs pass. Same-layer imports also
  need an allow entry. This opt-in replaces the starter's layer-edge matrix, not
  import resolution, cycle checks or impurity checks. `pure: true` enables the
  same conservative impurity checks on more layers without disabling them for
  starter-style domain and kernel paths.
- `graph` and `check` enforce the same policy and preserve exit codes: 1 for
  violations, 2 for invalid config. Unknown fields, versions, duplicate allow
  entries and missing layer references are input errors. There are no inline
  suppressions.

## Reviewed debt baseline

ARCH-008: Adopt a layer policy without silently overlooking new violations.
The baseline is explicit, versioned, and bound to an effective declarative policy.
Generate a preview (stdout only), review the exact counts, then commit the accepted
baseline separately so its approval can be audited. Neither command edits project
files. Protect changes to the baseline and CI invocation in repository review rules.

```sh
bun run architect -- baseline --root src --policy mach.architect.json > baseline.candidate.json
bun run architect -- check --root src --policy mach.architect.json --baseline baseline.candidate.json
```

Pass the same `--tsconfig` to both if compiler resolution is enabled. Preview writes
version 1 JSON with the policy fingerprint and each forbidden edge's source-relative
`from`, `to`, literal import `specifier`, and `count`. Paths and specifiers match
exactly; locations and prose do not. A line move alone does not require reapproval;
a different edge, import specifier or additional occurrence fails the check. A
removed occurrence makes the baseline stale (exit 1, ARCH-008), so the allowance
cannot silently live on. As with any snapshot, it detects differences against the
reviewed state, not edits that remove and recreate the exact same occurrences
between two checks. Reordering a policy without changing its effective values does
not invalidate the file. A different policy fingerprint or malformed JSON is an
input error (exit 2).

Only forbidden edges (ARCH-001) can be baselined. Cycles, unresolved imports,
unclassified files, unsupported imports and purity findings still fail (exit 1);
preview prints these remaining findings to stderr and exits 1 as well. In a
baselined JSON check, `diagnostics` holds active findings and `baselined` holds
the reviewed matches. Regular check and graph behavior is unchanged without
an explicit baseline; graph does not accept one.

## Candidate dependency adapter seam

ARCH-009: Keep declarative layer decisions independent of the compiler that
observes imports. The experimental `createDeclarativeLayerEvaluator(config)`
accepts nodes `{ kind: "file" | "package", path }` and directed edge observations
`{ from, to, specifier, location? }`. The path is slash-separated and relative
to the explicit source root. For a file it includes its filename; for a package
it names the package directory. The evaluator matches a file's containing
directory or the package directory itself, not the literal import string.
Adapters must report each import separately and locate it when possible as
`{ file, line, column }` with one-based positions. Without a location the
diagnostic uses the source node path and null positions.

The TypeScript observer resolves source imports and produces these observations.
The evaluator classifies nodes and applies the directed layer matrix without
reading project files or calling the TypeScript compiler. Resolution, TypeScript
impurity heuristics, graph cycles, and reviewed occurrence accounting remain
separate checks. Support for package-shaped observations does not yet claim a
Go adapter or language-independent purity checks. This is not a versioned plugin
protocol. The generated backend still uses the same single-file checker.

### Go compatibility proof

ARCH-010: A real standard-library Go module builds and tests with the native
toolchain. An added forbidden package edge also compiles but fails with
`ARCH-001`, identical to the TypeScript rule code under the same policy.
[The Go example](../examples/go/backend/README.md) describes the pinned
toolchain, CI command and narrow scope. This does not freeze an adapter protocol; Go generation is documented separately in [CREATE-011](backend-generation.md#go-backend-generation-create-011).


## Typed architecture core

The shared policy/evaluation modules are independent of compiler APIs. TypeScript observation orchestration consumes native syntax events and import resolutions; Go consumes normalized local package discovery output through its own adapter. Generated TS backends include the same checker modules under scripts with rewritten local imports. Native AST traversal, file operations, subprocess calls, hashing and UTF-8 encoding remain in compatibility adapters until the native TypeScript migration. Existing coverage limitations (including Go purity and test/build-tag coverage) still apply. See [LANG-007d](language-adapters.md#strict-typescript-migration-architect-slice).


The native TypeScript and Go observer implementations, checker composition, baseline/file and graph/hash adapters are now authored in TypeScript in the E2 candidate. The public .mjs entrypoints remain wrappers. Generated backends ship the typed native checker and existing wrapper, without a new dependency. The underlying scan scope and rule coverage are unchanged.

## Internal structure (F2c candidate)

The shared evaluator, observation contracts, diagnostics, graph, baseline and self-policy live in `src/domain/`. The pure `src/index.ts` exposes the observer-facing contract and evaluator. Native file reading, hashing, graph encoding and TS observation composition live in `src/adapters/node/`; CLI composition lives in `src/wiring.ts` and the entrypoints. Go supplies its own digest and consumes the pure index. Generated TypeScript projects retain `scripts/check-architecture.mjs` and embed only the reviewed TS checker closure, not the repository self-check or Go observer. Existing architecture diagnostic and policy semantics are unchanged.

## Versioned observation envelope (P1a)

ARCH-011 (LANG-003, LANG-004, LANG-005): The [v1 JSON schema](../protocols/architecture-observation-v1.schema.json) and pure `@mach-stack/architect/core` API define an additive observation contract. `parseObservationEnvelope(unknown)` validates decoded JSON, rejects unknown fields/versions/identities, and returns a fresh normalized envelope. `requireObservationAnalyses(unknown, required)` first validates the envelope, then rejects every required analysis whose coverage is not complete. The caller supplies a nonempty required list independently; coverage is a prerequisite, never a passing policy result. Existing diagnostic findings still require evaluation.

Identity is a closed language/observer/scope tuple for v1. The adapter version uses numeric major.minor.patch; accepting its syntax does not authenticate or pin an implementation. Nodes are file paths for TypeScript and package directories for Go (including "." for the module root). Paths are normalized, root-relative slash-separated strings; duplicate nodes and dangling endpoints fail validation. Edge occurrences are retained, including repeated imports. An optional edge location must belong to the source node. Diagnostic codes and one-based nullable positions retain the existing vocabulary; diagnostic file paths can refer to a failed discovery rather than a discovered node.

| Analysis | TypeScript | Go |
| --- | --- | --- |
| dependency-graph | Selected TS source inventory | Local packages in active Go discovery configuration |
| typescript-import-checks | Existing TS import rules | Unsupported |
| typescript-purity-heuristics | Existing conservative TS syntax checks | Unsupported |
| all-test-sources | Unsupported | Unsupported |
| all-build-variants | Unsupported | Unsupported |

Every analysis has an explicit coverage state: complete (ran to completion within declared scope, may contain findings), partial, failed, or unsupported. Supported IDs must be unique and consistent with coverage; unsupported means not declared by the adapter. Complete graph coverage requires nonempty inventory, and complete specialized analysis requires complete dependency inventory. The runtime parser enforces these cross-field constraints beyond structural JSON Schema. A Go graph cannot claim TS checks, all test sources or all build configurations. Complete TS coverage is not sound purity proof.

P1a is contract and conformance only: the existing native observers, evaluator, policy fingerprints, diagnostic IDs, baseline and CI remain unchanged. The new pure module is included in the existing reviewed generated TypeScript checker assets to preserve the local public index; it does not execute in existing checks. P1b must integrate real observations and fail-closed required-analysis selection before evaluation. P1c must enforce non-weakening composition. Untrusted observers can still fabricate claims; trusted adapter identity, revision/inputs and independent gate policy are separate concerns.

## Observer integration (P1b)

ARCH-012 (LANG-003/004/005): The built-in TS source observer emits a v1 envelope for the same selected files, edge occurrences and findings as its legacy records. The production TypeScript checker (including check, graph, baseline, generated TS checker and self-architecture) validates this envelope and requires complete dependency-graph, typescript-import-checks and typescript-purity-heuristics before node/edge policy evaluation. Its in-process record-kind sequence preserves encounter order: every validated node/edge/finding is consumed exactly once, and missing/excess/unknown order entries fail. The dependency graph used for cycle detection and report output is reconstructed from validated edges, not a separate adapter graph. Existing report shape, diagnostics, ordering, debt occurrence semantics and fingerprints remain unchanged. Empty TS inventory emits failed coverage and the existing ARCH-000 failure report (exit 1), never a passing result.

The built-in Go discovery emits an active-go-packages v1 envelope after successful native discovery. The Go evaluation entrypoint requires complete dependency-graph and Go identity, validates references, retains findings, and evaluates the same package policy; failed native discovery still throws. Go explicitly does not support TS import/purity heuristics, all test sources or all build variants.

Required analyses are fixed by each existing evaluation entrypoint, not chosen from the observed capability list. A completed analysis can still contain violations; unresolved/computed imports and purity findings remain failures. Exceptions during scanning/discovery do not yield successful observations. The legacy in-process helpers remain compatible for fixtures; no new public CLI or serialized observation command is introduced. The adapter version strings match the built-in manifest version and do not authenticate execution. Independent trusted policy/gate resolution and provenance remain P1c/P3/P4 work. New tests compare real observer reports with legacy evaluation and reject malformed/incomplete envelopes and omitted order entries before node/edge policy invocation.

## Non-weakening policy composition (P1c)

ARCH-013 (LANG-003/004/005): opt-in composed policy version 2 uses a mandatory base and explicitly named extensions, each containing a complete v1 declarative policy and an explicit list of extra required analysis IDs. There is no last-writer-wins merge, partial patch, replacement base, inline suppression or executable extension.

```json
{
  "version": 2,
  "base": {
    "requiredAnalyses": [],
    "policy": {
      "version": 1,
      "layers": [{"name":"domain","roots":["domain"],"pure":true},{"name":"infra","roots":["infra"]}],
      "allow": [{"from":"infra","to":"domain"}]
    }
  },
  "extensions": [{
    "id": "storage-boundary",
    "requiredAnalyses": ["typescript-import-checks"],
    "policy": {
      "version": 1,
      "layers": [{"name":"domain","roots":["domain"]},{"name":"infra","roots":["infra"]}],
      "allow": []
    }
  }]
}
```

- All members must classify each node, and all must allow each edge; a denial in any member blocks it. Classification failures take precedence over edge denials; within each category the first finding in base-first, then ASCII ID order is reported with existing diagnostic IDs. A classification failure is never baselinable. Each member is a complete policy over the same source inventory (not a partial overlay).
- Purity is the OR of all member purity flags. Required analyses are the union of explicit member lists, dependency-graph, the purity heuristic if any member declares a pure layer, and the existing native entrypoint defaults. A Go composition that requires TS purity or import analysis fails closed; the legacy standalone Go v1 behavior is unchanged. Unknown, duplicate, missing or unsupported requirements cannot become a passing observation. No coverage is inferred from extension names.
- Unknown fields, versions, malformed members, reserved/duplicate IDs, recursive composition and malformed v1 member rules are rejected. Member IDs and requirements are canonicalized; a composition fingerprint includes the base, sorted extension identities, effective member fingerprints and effective required analyses. A legacy v1 fingerprint remains unchanged. A baseline is still an explicitly reviewed exception for forbidden edge occurrences only and must match the complete composed fingerprint; old or changed composition baselines are rejected. An unclassified endpoint cannot be suppressed.
- Use the same explicit `--policy` path in TS check/graph/baseline and Go check. The pure core API uses `createLayerEvaluator` for either version; the raw legacy TS evaluation helper refuses composed policy because it cannot verify observation coverage. The generated TS checker contains the same implementation; no new dependencies or CLI flags.

This guarantee is conditional on the supplied base and selected extensions being trusted. It does not stop a worker from editing or replacing the policy document, selecting legacy v1, falsifying an observer or disabling CI. P3 resolves trusted plans; P4 independently protects selection, policy and verifier. Capability-specific policy discovery and distribution are later work.
