# Preset resolution — v0.2 first slice

Status: candidate implementation; not a generator release.

## Contract

- CREATE-001: Parse JSON-derived manifest objects with explicit schemaVersion 1, ID, exact version, kind, dependencies and conflicts. Reject unknown/missing fields, invalid identifiers, duplicate dependency IDs and duplicate/self conflicts.
- CREATE-002: Resolve requested exact versions plus their transitive dependencies. Return each selected preset once, dependency-first, ordered by ASCII ID/version traversal, independent of valid input ordering. Do not mutate inputs.
- CREATE-003: Reject duplicate catalog identities, missing roots/dependencies, cycles, conflicting versions for one ID and declared conflicts between selected presets (one-sided declaration is sufficient).
- CREATE-004: The resolver performs no filesystem, process, network or template execution. The existing application remains unchanged; the new typecheck and contract tests are additive required checks.

The manifest subset deliberately uses exact stable x.y.z versions, lowercase kebab-case IDs and no ranges or prereleases. A catalog may contain multiple versions of an ID, but only one version may be selected. Repeated identical root references are idempotent. Only selected dependency graphs are checked for cycles, missing dependencies and conflicts; the entire catalog is shape-validated. Input is JSON-derived data from a trusted, bounded catalog, not arbitrary hostile JS objects or an unbounded graph.

Example:

```json
{
  "schemaVersion": 1,
  "id": "backend",
  "version": "1.0.0",
  "kind": "application",
  "dependencies": [{"id": "base", "version": "1.0.0"}],
  "conflicts": []
}
```

Errors: MANIFEST_INVALID, DUPLICATE_MANIFEST, MISSING_DEPENDENCY, DEPENDENCY_CYCLE, VERSION_CONFLICT, PRESET_CONFLICT.

Verification: `bun run test:presets`; included in `bun run verify`. Tests live in verification/preset-contracts. Local isolated verification used Node 22.16.0 and TypeScript 5.8.3; the pinned Bun/TS7 matrix remains the authoritative repository gate.

## Not implemented

This is an internal typed resolver with a handwritten runtime parser, not full JSON Schema validation or a published SDK. No artifact or policy merge, preset composition cardinality checks, ranges, filesystem writes, hashes, CLI, generated-project verification or workspace migration yet. The recursive DFS assumes a small trusted catalog. Do not load or execute remote plugins. Subsequent slices must define complete manifests and JSON Schema, address input bounds, move the reference example without regressions, then add safe artifact planning/writing and clean generated-project CI.
