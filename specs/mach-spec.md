# Mach Spec: requirement documents

SPEC-001: The [version-1 JSON Schema](../packages/mach-spec/schema/requirements-v1.json)
requires a kebab-case document ID and 1–128 entries. Each entry has a stable ID
and a nonblank statement (up to 2048 characters). The entry prefix distinguishes
`REQ-` requirements from `INV-` invariants. Compact IDs such as `REQ-01` and
namespaced IDs such as `REQ-ORDER-001` are both valid. References can qualify an
ID with the document ID, e.g. `orders:REQ-01`. IDs should not be reused to
describe a different contract. Unknown fields and versions fail validation.

SPEC-002: Entry IDs must be unique within a document, regardless of contents.
The validator checks shape first, then reports duplicate IDs in document order.
Diagnostics use stable codes and JSON Pointer paths.

```sh
bun install --frozen-lockfile
node packages/mach-spec/src/cli.mjs validate --spec specs/orders.requirements.json
```

The checkout-local CLI accepts one UTF-8 JSON file up to 256 KiB. Exit 0 means
valid, 1 means structurally invalid or duplicate IDs (details in JSON), and 2
means usage, file or JSON input error. The [Orders example](orders.requirements.json)
preserves the four requirements and one invariant from [Orders & checkout](orders.md).
The Markdown contract remains the prose source; a regression test checks
this example against its requirement table. There is no automatic conversion,
approval state, requirement-to-test mapping, coverage or proof of correctness.

## Requirement-to-check links

SPEC-003 through SPEC-006: The [version-1 mapping schema](../packages/mach-spec/schema/mappings-v1.json)
qualifies each `entryId` with the mapping's `specId` and names its `testId`
and `gateId`. Test IDs are defined in an explicit
[version-1 catalog](../packages/mach-spec/schema/test-catalog-v1.json);
gate IDs come from the supplied [Verify manifest](verify-runner.md).
The catalog names a test title, source file, and the gate that runs it.
Duplicate catalog IDs or links, unknown references, and a link to a gate
other than the one declared for its test are rejected. Partial maps are
allowed when drafting; `--complete` requires a link for every spec entry.

```sh
node packages/mach-spec/src/cli.mjs validate --spec specs/orders.requirements.json \
  --mapping verification/spec/fixtures/orders.mapping.json \
  --test-catalog verification/spec/fixtures/orders.tests.json \
  --gates verification/spec/fixtures/orders.gates.json --complete
```

The Orders example links the existing checkout, cancellation and memory store
tests to a native Node test gate. Validation checks declared references but
does not discover or execute tests or gates, verify catalog titles against
source, or establish that a test is sufficient or passed. Run Verify
separately for current execution evidence.
