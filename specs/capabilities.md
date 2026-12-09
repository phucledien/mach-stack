# Open capability protocol — P5 design

Status: proposed, not implemented. The existing P3a resolver accepts only reviewed exact built-in combinations; P5 extends this model after P4 has established independent authorization and verification. This design does not authorize loading third-party executable code or changing the current trust boundary.

## Goal and non-goals

A project can adopt, extend or author an integration without waiting for a Mạch release. A capability is a versioned engineering contract that contributes reusable architecture constraints, verification obligations, artifacts or infrastructure requirements. Ordinary libraries and business modules need not be capabilities. Mạch is not an application runtime, dependency registry or remote plugin marketplace.

## CAP-001 — Universal contract

Built-in, project-local and eventually external packages use the same versioned schema and conformance suite. A manifest declares a namespaced identity, exact version and schema version, supported language/adapter and preset versions, exact capability dependencies/conflicts, artifact ownership, declarative policy contributions, required gate recipes and tool/infrastructure requirements. Reject unknown fields, unsupported schema/identity, ambiguous namespaces, duplicate IDs, unresolved references and unsupported combinations. Bound manifest size, graph depth and artifact count before processing. Catalog inputs are JSON-derived data, not arbitrary JS objects.

Illustrative package layout (not a shipped schema or CLI):

```text
capabilities/temporal/
  manifest.json
  architecture.json
  gates.json
  templates/
  migrations/
  verification/
  README.md
```

```yaml
schemaVersion: 1
id: acme/temporal
version: 1.0.0
compatibility:
  language: typescript
  adapterVersion: 0.1.0
  preset: backend
  presetVersion: 1.0.0
requires: []
conflicts: []
architecture:
  - deterministic-workflows
  - activity-side-effect-boundary
verification:
  required:
    - workflow-replay
    - workflow-determinism
    - temporal-integration
```

Names, schema fields and commands here are illustrative; P5a must define the precise bounded JSON schema and fixtures before runtime implementation. Existing preset IDs and adapter manifests remain compatible; capability identity is a separate contract. References must resolve to concrete declared policy/gate definitions; declaring a name alone supplies no guarantee.

## CAP-002 — SDK and conformance

Provide a pure typed manifest parser, deterministic resolver, plan API, authoring template and conformance CLI usable without modifying Mạch core. Test positive and negative cases for schema, compatibility, exact identity, dependency cycles/conflicts, deterministic order, safe paths and artifact collisions, non-weakening policy/gate composition and migration preconditions. Require capability-specific positive examples and meaningful negative controls; infrastructure-dependent gates must exercise actual declared infrastructure before claiming support. Conformance establishes protocol behavior, not correctness of arbitrary integrations, dependencies or scripts.

## CAP-003 — Local registration and approval

An owner or coding agent can author a local capability without an upstream release. Initially use a bounded, explicit local catalog; no auto-discovery or network fetch on verify. Drafts cannot change the effective engineering contract. Resolve and inspect data and artifact digests without executing draft code. The project owner independently authorizes the exact package content digest, source, dependency closure, selected versions and resulting policy/gate/ownership diff. Store this authorization outside worker control and bind it to the approved transition. A candidate-written lockfile or receipt is not proof of approval. No self-approval, trust on first use, silent update, or implicit permission to execute hooks. Changes to approved contents or dependencies invalidate approval even if the version string is unchanged.

Illustrative lifecycle:

```text
draft -> conformance + review -> owner-authorized transition
      -> staged migration -> independent verification -> active
```

The authorization applies to the exact reviewed transition, not to arbitrary subsequent candidate edits. A failed migration leaves the old active contract authoritative. Retain authorization and verification evidence; subsequent verification reuses the approved content identity without repetitive human approval.

## CAP-004 — Non-weakening composition

Resolve a bounded dependency graph using exact identities and canonical ordering, reusing the existing preset resolver where suitable. Compute a union of trusted language/preset/project/capability obligations. Preserve every existing required gate and required observation; a duplicate gate ID is legal only if the complete definition is semantically identical, otherwise reject. Do not silently replace argv, cwd, timeout, required coverage or policy severity; fail closed on unresolved references. Reuse the reviewed shared policy composition rules (ARCH-013) and required plan rules (VERIFY-010) instead of creating independent bypass paths.

An authorized addition must verify all existing and new obligations against the candidate revision and intended target contract before activation. The verifier derives the expected transition independently of the candidate manifest. Missing toolchain, infrastructure, unknown capability or incomplete coverage is non-passing, never a skipped required gate.

## CAP-005 — Existing-project migration

Plan first: enumerate dependencies, artifact additions/updates, preimage hashes, collisions, architecture changes, required gate changes, infrastructure and authorization needs. Dry run performs no writes, network operations or executable hooks. Applying an approved plan checks unchanged preconditions, rejects traversal/symlink escape and unmanaged file overwrite, and tracks generated artifact ownership; user-owned modifications require explicit conflict resolution. Separate declaration/planning from reviewed execution of install, infrastructure or migration commands. Never claim transactional rollback of external side effects; record failures and recovery instructions. Verify the actual resulting revision before activation.

## CAP-006 — Upgrade and removal

An upgrade is a new reviewed exact-content transition, not an implicit semver update. Removal must detect dependents, identify ownership and cleanup, and explicitly enumerate dropped obligations and coverage. Any weakening requires a separately authorized policy revision and independent verification; ordinary add/update cannot waive existing gates. Never remove tests or business data silently. Retain old contract/evidence for audit, invalidate stale receipts and requirement mappings, and use the newly approved contract only after the migration passes. Failure does not activate the new contract.

## CAP-007 — External distribution

After local capability support is verified, support explicit acquisition of immutable external artifacts with exact source and digest, dependency closure, provenance metadata and review. Distribution and discovery are separate from trust: a signature or registry listing does not constitute project authorization. Never execute remote code at discovery/resolve time; only explicitly approved commands may run in the independently controlled environment with scoped privileges. No floating versions, automatic updates or arbitrary plugin imports in the pure core. A hosted marketplace is out of scope until adoption justifies it.

## Reference implementations and acceptance

PostgreSQL (real constraints, concurrent transactions, migration checks) and property testing (seeded reproducibility and domain invariants) are first reference integrations. Add a project-local fixture with an identity not known to Mạch core to demonstrate extensibility. Verify that it can be authored, registered, dry-run planned, authorized and applied with no core change, then independently checked. Test rejected unknown/unapproved identities, altered same-version content, gate deletion/substitution, unsupported combination, conflicts, unsafe path or ownership changes, failed migration, stale evidence and unauthorized removal. Preserve existing generated TS/Go compatibility and full verification gates. No support for a capability or platform is claimed without actual evidence.

## Proposed CLI (not implemented)

```sh
mach capability init temporal
mach capability validate ./capabilities/temporal
mach add acme/temporal --dry-run
mach add acme/temporal
mach capabilities
mach upgrade acme/temporal
mach remove acme/temporal --dry-run
mach diff
mach verify
```

The add/upgrade/remove command must not imply automatic owner approval; the P4 authorization mechanism decides eligibility. Exact flags and transport are deferred to the relevant slice.

## Contract transition integration (P5)

Capability lifecycle uses [CONTRACT-001/002](contract-transitions.md) for semantic diff, independently approved transition identity, old/new obligations and activation. Ordinary project spec/rule changes use the same mechanism. P4c/d reserve fail-closed identity integration; no implemented transition authorization is claimed.
