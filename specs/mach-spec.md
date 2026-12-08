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
