# Shared policy ownership

The current shared evaluator lives in [Mach Architect](../packages/mach-architect/src/check.mjs). [Go reference policy](../examples/go/backend/mach.architect.json) is application-specific. Verification policy and profile examples live under [verification/verify](../verification/verify/). Extract reusable declarative policies only after conformance fixtures demonstrate equivalent enforcement. Never weaken existing required gates.

- `self/tooling-v1.json`: explicit source classification and dependency allowlist for Mạch tooling itself; see [spec](../specs/self-architecture.md). Changes require architectural review, not routine repair of a failing check.

Structured packages may use directory roles instead of per-file role registration. External dependencies and exact cross-package pairs are still reviewed. See SELF-005 in the self-architecture spec.

- `self/compatibility-v1.json`: exact JavaScript compatibility export inventory plus reviewed bootstrap and fixture exceptions. Enforced by `bun run test:packages` (SELF-009).
