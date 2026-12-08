# ADR 0001 — Domain-first modular monolith

Status: accepted for this reference starter.

Context: agent-assisted teams need localized context, enforceable boundaries and fast feedback.

Decision: organize by business capability; expose public contracts and composition-only wiring. Keep pure domain decisions separate from IO. Use TypeScript strict settings, an import-graph fitness check and executable acceptance criteria.

Alternatives: technical layers (simple but scatters feature context), microservices (unnecessary network and operational cost for the starter), uniform clean architecture folders (overhead for small modules).

Consequences: module ownership is explicit, but cross-module workflows need careful consistency design. Memory storage is illustrative, not production persistence.
