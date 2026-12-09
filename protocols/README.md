# Shared protocol ownership

Canonical schemas currently live with their implementation: [preset manifest](../packages/preset-sdk/schema/manifest-v1.json), [requirements and mappings](../packages/mach-spec/schema/), [verification runner contract](../specs/verify-runner.md). Do not duplicate schemas. Consolidation and external adapter protocol versioning are tracked in the [language contract](../specs/language-adapters.md).

The [built-in language adapter manifest v1](language-adapter.schema.json) is canonical here. It is metadata only, not an executable plugin or verification authorization protocol.

[Architecture observation envelope v1](architecture-observation-v1.schema.json) is the canonical structural schema (P1a candidate). The pure Architect runtime parser additionally checks referential integrity and capability/coverage consistency. It is not a trusted receipt, policy result or executable plugin contract. See [ARCH-011](../specs/architect-core.md#versioned-observation-envelope-p1a).
