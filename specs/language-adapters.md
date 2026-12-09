# Language adapters and native commands

Status: proposed contract; current implementation supports only the built-in TypeScript and Go planners and a limited Go architecture proof.

## Current behavior

- Create selects a built-in planner by language; TypeScript remains default. Planners receive the trusted asset reader from the generator and return planned files, preset identities and lock metadata. Only Create owns output writes and hashes.
- Architect TypeScript uses a compiler-aware checker. Go uses go list and shares the declarative policy evaluator; it does not check Go purity, external dependencies, test/build-tag variants or source-level diagnostics comprehensively.
- Verify accepts an explicit gate manifest with argv, cwd and timeout; profiles and independent required IDs are separate. Generated Go CI currently runs native build/test; the checkout-local proof additionally runs Architect and Verify.
- No stable external plugin protocol, automatic command registry or standalone Mach executable is shipped.

## Proposed requirements

LANG-001: Select exactly one supported language and application preset, with explicit versioned compatibility metadata. Resolve capabilities deterministically; reject unknown/unsupported combinations.
LANG-002: Language adapters describe required native toolchain versions, command argv, working directory, prerequisites, timeouts and expected diagnostics. Run argument arrays without shell interpolation. Resolve only trusted, pinned adapters.
LANG-003: Dependency observers return normalized nodes and directed edges with language, resolution coverage and optional source locations. Shared policy evaluates normalized data; unsupported analysis is explicit, not success.
LANG-004: Required gate IDs are derived from independently reviewed policy and selected capabilities. Missing tools, skipped gates, malformed reports and unsupported required checks fail closed. Evidence binds revision, policy, effective plan and relevant tools/inputs.
LANG-005: Conformance fixtures cover deterministic generation, positive/negative edges, unsupported input, malformed adapter reports and missing tools. Keep native test commands available without Mach.
LANG-006: Generated CI installs only relevant pinned tools. Standalone non-JS project tooling should not require Node or Bun once distribution is implemented. Never execute remote template code.

## Proposed command mapping (not shipped as a unified CLI)

| Mach command | TypeScript | Go | Rust (planned) |
|---|---|---|---|
| setup | bun install --frozen-lockfile | go mod download + go mod verify | cargo fetch --locked |
| dev | bun run dev (when preset defines it) | go run ./cmd/server | cargo run |
| build | bun run build | go build -mod=readonly ./... | cargo build --locked |
| fmt | biome format --write | gofmt -w on project Go files | cargo fmt |
| lint | biome lint | go vet + pinned staticcheck | cargo clippy --locked |
| test | bun run test | go test -mod=readonly ./... | cargo test --locked |
| architect check | TS observer/policy | Go observer/policy | Rust observer/policy |
| verify | preset gates + shared engine | preset gates + shared engine | preset gates + shared engine |

Formatting verification must fail on unformatted files rather than relying on gofmt -l exit status. Race detection requires a supported platform and CGO/toolchain prerequisites; integration services and bounded fuzz checks are capability/risk-dependent. CI must use readonly dependencies and check that tracked lockfiles are unchanged. Tool versions and commands above are design defaults, not compatibility guarantees.

## Migration acceptance

1. Existing TS and Go generation tests, including packaged parity and native CI, keep their coverage.
2. Root commands and default TS behavior stay unchanged; generated output remains byte-compatible for identical inputs except an explicitly reviewed change.
3. Source examples and language assets are separated physically; no unrelated native toolchain is required in generated apps.
4. Run full repository CI; retain actual evidence, do not infer success from file moves.
