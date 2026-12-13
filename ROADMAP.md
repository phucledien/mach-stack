# Mạch — Product & Engineering Roadmap

> Less prompting. More engineering.
>
> Designed for humans. Built with agents. Verified by machines.

Status: foundation and P1–P3 complete; P4 protection next · December 9, 2026

## Vision

Mạch is a model-agnostic, deterministic-first software engineering toolkit designed across languages, with TypeScript as the primary implementation and Go as a compatibility proof. It helps humans and coding agents start with sound architecture, implement against explicit contracts, mechanically verify changes, and evolve a codebase without weakening its constraints.

Mạch is a source-owned reference architecture and a set of optional development tools, not a mandatory application runtime.

**Principles:** deep business modules, typed domain states, functional core / imperative shell, explicit side-effect boundaries, executable verification, and incremental complexity.

**Non-goals:** building another coding model or agent runtime; replacing compilers or test frameworks with LLM judgment; requiring a runtime framework; automatic large-scale refactoring of existing repositories.

```mermaid
flowchart TD
    I[Human intent and constraints] --> C[Mach Create]
    C --> S[Mach Spec]
    S --> A[External coding agent]
    A --> V[Mach Architect and Verify]
    V -->|Failed checks| A
    V -->|Verified change| R[Review and merge]
    R --> E[Continuous improvement]
    E --> S
```

## Current state and next task

**Verified foundation baseline:** [main `0b73132`](https://github.com/phucledien/mach-stack/commit/0b73132a168722803844c887df7171e3719fdae3), PR #41. [CI 48227531152](https://github.com/phucledien/mach-stack/actions/runs/48227531152) passed all three jobs (Node 22, Node 24, Go); the squash-merged tree matches the tested PR tree. Both Node lanes built, checksum-verified and uploaded Create archives. See [foundation evidence](docs/foundation-evidence.md#polyglot-foundation-exit). This is evidence for that tree, not every subsequent change.

**Foundation A–G is closed.** PR #42 documentation handoff passed [CI 48228471930](https://github.com/phucledien/mach-stack/actions/runs/48228471930) (Node 22/24 and native Go) and squash-merged as `0a00b825`. Keep existing architecture and verification gates. Do not reopen broad refactoring without a concrete product blocker.

| Product area | Status on baseline | Remaining |
|---|---|---|
| Foundation | Verified complete for agreed scope | Maintain gates; broader lint/format policy separate |
| Create | Built-in TS and Go generation, local Create archive verified | General capability composition, module generation, public distribution |
| Architect | Checkout-local TS checker, declarative policy, baseline and graphs verified; narrow Go proof | Observation v1, observer integration and composition verified; distribution and protection pending |
| Verify | Checkout-local runner, profiles, receipts, local scope verified | Trusted automatic gate plans, independent merge protection, unified CLI |
| Spec | Versioned requirement and mapping validation verified | Coverage/diff, revision invalidation, workflow integration |
| Harness | Task template/guidance only | Executable task/context/scope/repair contracts |

### Product execution order (authoritative next work)

Each item is planned unless explicitly marked implemented. The release sections below retain detailed goals and exit gates; version labels are targets, not published releases.

| ID | Milestone | Implemented / starting point | Remaining and acceptance criteria | Evidence |
|---|---|---|---|---|
| P1 | Shared Policy Protocol — **COMPLETE** | P1a/P1b/P1c verified and merged | Maintain existing gates; protected policy selection P3/P4 | [ARCH-013](specs/architect-core.md#non-weakening-policy-composition-p1c), [P1c CI](https://github.com/phucledien/mach-stack/actions/runs/48239539082) |
| P2 | Universal Command Registry & doctor — **COMPLETE** | P2a typed command plans and P2b doctor verified | Unified execution integration P3b | [P2b CI](https://github.com/phucledien/mach-stack/actions/runs/48257016874) |
| P3 | Required gates & unified CLI — **COMPLETE** | P3a/P3b1/P3b2 verified and merged | Resolve required gates independently of worker config; connect create/setup/doctor/dev/build/test/architect/spec/verify; compatibility and generated-project E2E | [Verify runner](specs/verify-runner.md); [P3b2 CI](https://github.com/phucledien/mach-stack/actions/runs/48279038518) |
| P4 | Protected Verification & public MVP — **NEXT** | Local revision-bound receipt, policy/plan/input evidence | Independently reviewed trusted policy/verifier and required checks; adversarial bypass tests; release packaging and supported toolchain matrix | [Verify evidence](docs/verify-mvp-evidence.md); no configured protection or signed provenance claimed |
| P5 | Open composable capabilities & Spec traceability | Preset resolver and explicit requirement-to-check mapping | Universal contract, SDK/conformance, local registration, safe composition and lifecycle; PostgreSQL/property testing references; external distribution after local proof; coverage/diff and revision invalidation | [Capability design](specs/capabilities.md), [Preset resolution](specs/preset-resolution.md), [Spec](specs/mach-spec.md); planned |
| P6 | Application presets | Backend reference implementations | Mature HTTP backend, Next.js, Worker; independent generated CI and documented compatibility | No claims for untested presets |
| P7 | Mach Harness | Agent guidance and task template | Model-agnostic task/scope/context/evidence APIs, repair loop and risk approval; external integration E2E | Template only |
| P8 | Language expansion and stable release | TypeScript primary; narrow Go proof | Go first-class, then Rust/Swift one at a time; pinned standalone distribution without JS runtime for non-JS projects; security review and adoption | No Rust/Swift support claimed |

P4 protection design can be specified alongside P1–P3, but do not claim protected unattended merges until independently configured and tested. General capability/preset expansion follows the MVP prerequisites. Broader formatting enforcement, dependency-aware CI and benchmarks remain separate work, not excuses for another foundation rewrite.

### Current implementation slice: P4d2c.5b6 — Dedicated Negative Sandbox Preparation (repository allocation pending)

**P1a complete:** [PR #43](https://github.com/phucledien/mach-stack/pull/43), verified head `b62488e83389839cbfa6c19483a0c51fcbcec09d`, [CI 48229300487](https://github.com/phucledien/mach-stack/actions/runs/48229300487) passed Node 22/24 and Go; the merged tree is identical to the tested tree on [main `69b9b8e`](https://github.com/phucledien/mach-stack/commit/69b9b8ecda7a64b6b5d05df51f2cdb08c7c5c3da). The v1 schema, runtime parser and fail-closed coverage precondition are in [ARCH-011](specs/architect-core.md#versioned-observation-envelope-p1a).

**P1b complete:** [PR #44](https://github.com/phucledien/mach-stack/pull/44), tested head `8b25ebd55df041751c0250306e3d3d0547b11ba9`, [CI 48238368912](https://github.com/phucledien/mach-stack/actions/runs/48238368912) passed Node 22/24 and Go, 34 Architect tests passed and merged [main `97e507e`](https://github.com/phucledien/mach-stack/commit/97e507efb342ee0739273338176e173340048bea) has the tested tree. [ARCH-012](specs/architect-core.md#observer-integration-p1b) integrates real built-in observers.

**P1c complete / P1 exit:** [PR #45](https://github.com/phucledien/mach-stack/pull/45), final tested head `24ca1c29edfb1cc05d988dae086e8c01969faa51`, [CI 48239539082](https://github.com/phucledien/mach-stack/actions/runs/48239539082) passed Node 22/24 and native Go. Squash-merged [main `85f33ff`](https://github.com/phucledien/mach-stack/commit/85f33ffeaa4316b561966c8fdc2b00055deb881b) has the tested tree. [ARCH-013](specs/architect-core.md#non-weakening-policy-composition-p1c) provides non-weakening composition, required-analysis union and deterministic fingerprints. P1 is complete for the agreed built-in scope; protected selection remains P3/P4.

**P2a complete:** [PR #46](https://github.com/phucledien/mach-stack/pull/46), tested head `0cc9df00936dbae40220a68242bd3fe7d1c88742`, [CI 48240731545](https://github.com/phucledien/mach-stack/actions/runs/48240731545) passed Node 22/24 and native Go; 16 adapter tests passed (5 new). Squash-merged [main `9c6aa6e`](https://github.com/phucledien/mach-stack/commit/9c6aa6e1923abdcf832d23f5fe4121057a655f65) has the tested tree. [LANG-002a](specs/language-adapters.md#typed-native-command-plans-p2a) specifies typed native command plans.

**P2b complete / P2 exit:** [PR #47](https://github.com/phucledien/mach-stack/pull/47), tested head `51572a3349b39bad103ce2d139c38395a1967dff`, [CI 48257016874](https://github.com/phucledien/mach-stack/actions/runs/48257016874) passed all three jobs (Node 22/24 and native Go); squash-merged [main `b830099`](https://github.com/phucledien/mach-stack/commit/b830099329530254166c4b79e78bd3b903304cfd) has the identical tested tree. [LANG-002b](specs/language-adapters.md#native-toolchain-doctor-p2b) resolves trusted prerequisite requirements and probes only Node/Bun/Go release versions with fixed commands, bounded output/deadline, outside the project root, with an explicit environment. Missing, wrong, unsupported or failed tools report not-ready. Linux/macOS native adapter; current CI verifies Linux only. Checkout-local entrypoint and configured API, not yet unified CLI.

- Acceptance: numeric exact/minimum version matching; missing/incompatible/unsupported/failed/timeout/invalid output tests; hostile project PATH and environment controls; real Node/Bun and Go probe CI; no project scripts/config execution or install; all existing verification, frozen lockfile and packed generator parity. Review the narrowly scoped new native adapter import declaration ([ADR 0004](docs/adr/0004-doctor-probe-boundary.md)); no change to existing role/cross-package restrictions or gates.
- **P3a complete:** [PR #48](https://github.com/phucledien/mach-stack/pull/48), tested head `444c77a1065bc3f7de3dba907befc72908cbed31`, [CI 48258218229](https://github.com/phucledien/mach-stack/actions/runs/48258218229) passed Node 22/24 and native Go; squash-merged [main `bf915c2`](https://github.com/phucledien/mach-stack/commit/bf915c2d81fc3bc1cb8696c60c004c85cf44ea6e) has the identical tested tree. [VERIFY-010](specs/verify-runner.md#independently-resolved-required-plans-p3a) resolves mandatory gates from exact independently reviewed language/preset/capability recipes, rejects altered serialized plans against an external expected selection, and preserves existing Verify profiles and evidence. Acceptance: generated check parity for TypeScript and Go, exact plan validation, negative controls for missing/substituted/reordered gates and unsupported combinations, strict type checks and existing full CI. Verified for the agreed resolver scope; no protected execution claim.
- **P3b1 complete:** [PR #49](https://github.com/phucledien/mach-stack/pull/49), tested head `76ae1935416bc08ec8654ffcd6fe7c5a720bc6aa`, [CI 48261761104](https://github.com/phucledien/mach-stack/actions/runs/48261761104) passed all three jobs; squash-merged [main `7e53fd8`](https://github.com/phucledien/mach-stack/commit/7e53fd823afc7358e953252099b855805d6a2efd) has the identical tested tree. [VERIFY-011](specs/verify-runner.md#unified-checkout-execution-p3b1) connects Create, Doctor, finite native commands and required Verify/receipt execution through the checkout root CLI. Acceptance: real generated TS and Go E2E, invalid/unsupported option controls, mandatory gates despite candidate gate file changes, failing code and receipt rejection, all existing CI. Verified for the agreed finite execution scope.
- **P5 design baseline:** [PR #50](https://github.com/phucledien/mach-stack/pull/50) documents open capabilities; [post-merge CI 48277739687](https://github.com/phucledien/mach-stack/actions/runs/48277739687) passed all three jobs on combined main `2a1fbdf41aca4c2c33b7f7a5207abaef5ae52b92`.
- **P3b2 complete / P3 exit:** [PR #51](https://github.com/phucledien/mach-stack/pull/51), tested head `93284407cece967e05e97d96745d5ab8a8c95cb9`, [CI 48279038518](https://github.com/phucledien/mach-stack/actions/runs/48279038518) completed successfully on Node 22, Node 24 and native Go. Squash-merged [main `2e20ea9`](https://github.com/phucledien/mach-stack/commit/2e20ea91c69f8a1e60b8fbe34fa08be7047a8244) and verified head share tree `ec04c765f704af89a6c5cedf7e44fa63fc091bbf`. [VERIFY-012](specs/verify-runner.md#unified-checkout-command-lifecycle-p3b2) adds Go dev/cancellation, Architect/Spec dispatch and receipt evidence flags; real generated project and compatibility controls passed. No independent protection claim.
- **P4a complete:** [PR #52](https://github.com/phucledien/mach-stack/pull/52), tested head `31680a9879bd71e0f762cc8922477453f0177c32`, [CI 48296807027](https://github.com/phucledien/mach-stack/actions/runs/48296807027) passed Node 22/24 and native Go. Squash-merged [main `597d974`](https://github.com/phucledien/mach-stack/commit/597d974fbb156341812ee93b1bb371b949b0ec0e) shares exact tree `06297bfb58e3fdc07676f89362909784794e4dcb` with the tested head. [VERIFY-013](specs/protected-ownership.md) provides ownership decisions and revision-bound approvals; independent enforcement is not yet configured.
- **P4b1 complete:** [PR #53](https://github.com/phucledien/mach-stack/pull/53), tested head `2c210dedd13cdd58cca755160595b2e0fda485ee`, [CI 48304251563](https://github.com/phucledien/mach-stack/actions/runs/48304251563) passed Node 22/24 and native Go. Squash-merged [main `f6ce136`](https://github.com/phucledien/mach-stack/commit/f6ce13630a07eb63e5fe7f0c4594ca138a3cbb01) shares exact tree `2213dd30ce3f015f51e40fdbf8361d8b661994d7` with the tested head. [VERIFY-014a](specs/trusted-candidate-snapshot.md) stages authorized committed data only.
- **P4b2 complete:** [PR #54](https://github.com/phucledien/mach-stack/pull/54), tested head `179e5adc374f23a360ba3748ce5495b9512a0421`, [CI 48307830180](https://github.com/phucledien/mach-stack/actions/runs/48307830180) passed Node 22/24 and native Go; the mandatory Node 22 real Docker fixture passed. Squash-merged [main `2ef7323`](https://github.com/phucledien/mach-stack/commit/2ef73239617841ed9d5016047e18aaae8f1bcced) shares exact tree `6d864694129b0473b2dd5b274088a995ee9b6a7b` with the tested head. [VERIFY-014b](specs/isolated-gate-execution.md) provides offline Linux isolation, not independent merge enforcement.
- **P4b3 complete:** [PR #55](https://github.com/phucledien/mach-stack/pull/55), tested head `9e0dae2276940950fcde39d8ad61527df844dc2b`, [CI 48326827325](https://github.com/phucledien/mach-stack/actions/runs/48326827325) passed Node 22/24 and native Go, including mandatory Node 22 real Docker security and generated TS/Go parity. Squash-merged [main `ed2a173`](https://github.com/phucledien/mach-stack/commit/ed2a173d27d0548e24dc5dc31281570d92f45ec0) shares exact tree `cbd4e01fc08ab298d3a709d534e29921885b5add` with the tested head. [VERIFY-014c](specs/isolated-project-parity.md) proves built-in offline generated-project scope.
- **P4c complete:** [PR #56](https://github.com/phucledien/mach-stack/pull/56), tested head `fb7556f5f64da37f465c330d70cafacbcc087ca6`, [CI 48524739454](https://github.com/phucledien/mach-stack/actions/runs/48524739454) passed Node 22/24 and native Go, including real Docker evidence issuance and generated TS/Go parity. Squash-merged [main `6b9ab53`](https://github.com/phucledien/mach-stack/commit/6b9ab533f672262c6db103b0238d90e85abb4f2d) shares exact tree `b883015dc79e5d0085555fc55e62bd522bbe23e6` with the tested head. [VERIFY-015](specs/trusted-evidence.md) signs complete isolated success and rejects unsupported transitions.
- **P4d1 complete:** [PR #57](https://github.com/phucledien/mach-stack/pull/57), tested head `b416579d15fb4ef63259b158bb56d3ce5fceae9c`, [CI 48587961172](https://github.com/phucledien/mach-stack/actions/runs/48587961172) passed Node 22/24 and native Go, including Docker evidence-to-eligibility and generated TS/Go parity. Squash-merged [main `d334e07`](https://github.com/phucledien/mach-stack/commit/d334e0726da2d35197741c2f219ea1aaebc4712c) shares exact tree `02320a2c58ade68e62fb3541663078f3a2a3dd16` with the tested head. [VERIFY-016a](specs/merge-eligibility.md) consumes a PR-bound request once durably.
- **P4d2a complete:** [PR #58](https://github.com/phucledien/mach-stack/pull/58), tested head `4f90a4ebd5dc6c132a498a244d7cd5a73c551ae0`, [CI 48816316941](https://github.com/phucledien/mach-stack/actions/runs/48816316941) passed Node 22/24 and native Go, including Docker isolation and generated parity. Squash-merged [main `d61d5e6`](https://github.com/phucledien/mach-stack/commit/d61d5e6a8c509595b3d7bdc9180ebaee7eb2b5a4) shares exact tree `13afe3870c1e4c4f219915eb5b4fb334583e4af9` with tested head. [VERIFY-016b](specs/github-check-publication.md) provides fixture-verified GitHub publication, not deployed enforcement.
- **P4d2b1 complete:** [PR #59](https://github.com/phucledien/mach-stack/pull/59), tested head `8540afd89df9b7c428c8fd252fd2800544511255`, [CI 48825948667](https://github.com/phucledien/mach-stack/actions/runs/48825948667) passed Node 22/24, native Go, Docker and generated parity. Squash-merged [main `75fdc36`](https://github.com/phucledien/mach-stack/commit/75fdc360e86941358e45b1d2d7822ef667557841) shares exact tree `01293adc011f6c0fc22c91fc585298c7ed0c0182`. [VERIFY-016c](specs/github-check-lifecycle.md) provides fixture-verified publication/revocation lifecycle.
- **P4d2b2 controller implementation verified:** [PR #60](https://github.com/phucledien/mach-stack/pull/60), tested head `9d530f75fede00f99c07881f1aca44c183819ad2`, [CI 48838766868](https://github.com/phucledien/mach-stack/actions/runs/48838766868) passed all three jobs including real Docker and generated parity. Squash-merged [main `beac254`](https://github.com/phucledien/mach-stack/commit/beac254cc3c3da1ddb516f2918e34674da01f631) shares exact tree `949dc7eed164c2cad833335849818c757ac3d392`. The [controller](specs/github-disposable-merge.md) is fixture-verified, not live enforcement proof.
- **P4d2b2 operator runner verified:** [PR #61](https://github.com/phucledien/mach-stack/pull/61), tested head `0dc0a67ead4fe08d133c0e0545b013070db0ccbf`, [CI 48841900728](https://github.com/phucledien/mach-stack/actions/runs/48841900728) 3/3 including real Docker isolation and parity; merged `eb4127f75f21991f106caf70ef25d5f24dcb4d37`, exact tree `a603bc92d278228b14616c24ab1528731e471db2`. Independent reviewer 46081290 approved exact sandbox PR #1 HEAD.
- **Live compatibility follow-up:** [PR #63](https://github.com/phucledien/mach-stack/pull/63) verified head `8ed21ef05aeceea6773e062de0a85878149efd90`, [CI 48931172004](https://github.com/phucledien/mach-stack/actions/runs/48931172004) 3/3, merged `97a31e26596870d6961eb475560a6b3c92933318`, exact tree `dc7b0c1ecf9443a780995ff6493fa7d439f8870d`: supports stateless App bearer tokens. Operator on InstaBox reports read-only REST metadata omits merge settings; fixed GraphQL read-only query returns matching repository ID, autoMergeAllowed=false and squashMergeAllowed=true (HTTP 200). [PR #64](https://github.com/phucledien/mach-stack/pull/64) tested head `95e05a66ae32fc4fbbe9c5e0496032f3adb96977`, [CI 48933956554](https://github.com/phucledien/mach-stack/actions/runs/48933956554) 3/3, merged `0c338df2bb17bec38f7c6408f70bce0ac1a577c9`, exact tree `220e390c53bc6775ea4a6434358fd5daaa4a3995`. No gate changes.
- **Live isolated controls observed (operator report, 2026-12-12):** InstaBox x86_64, verifier `0c338df2bb17bec38f7c6408f70bce0ac1a577c9`, image `sha256:686e765c6ec1020f946ba08ab7892890b832ba7109c6f957d461266976d62128`, protection digest `5270075bb76c86d4702b9191c155196f58fb443c5a7cfe590b15e7b525f06ff2`. Two verification-only attempts reported PR #2 build exit 0, test exit 1, no evidence; PR #1 build/test exit 0, evidence issued in memory, no check/merge writes. Both exited 1 at final token revocation fetch; exact network cause unconfirmed. [PR #65](https://github.com/phucledien/mach-stack/pull/65) verified HEAD `506e5c4a147583ec04e7065630363858e667a9e1`, [CI 48938430727](https://github.com/phucledien/mach-stack/actions/runs/48938430727) 3/3, merged `82d8b17c71ba668f0fc31544c071abd41ba20cb9`, exact tree `f98e56f6d9319715f7459035b9681b5cffbafabf`. Operator then reports revocation confirmed, both isolated controls as expected and exit 0 at this revision.
- **Live settled provider denial (operator report plus independently reconciled GitHub state, 2026-12-12):** first exercise rejected missing-check PR #1 merge PUT with HTTP 405, unchanged baseline, open PR. The exact denial reason is not independently established. Subsequent preflight stopped because GitHub regenerated synthetic merge `c25cab12f098d33c236f45be27c1b2a08b9d0dae` to `3d3f5597a2f53b0e72d05b0910c871dfa5b1ac5d`; both have identical ordered base/head parents and verified tree. Independent read confirms no trusted check/status on HEAD or either merge SHA, unchanged base and review. Operator reports ledger contains exactly original attempt, negative isolated proof and settled missing-check proof (no registration/consumption/claim/authorized merge attempt). Narrow explicit recovery candidate preserves all files, requires unchanged authority and fresh checks, never repeats the negative PUT, creates a permanent recovery marker and fresh request, pins the observed synthetic SHA before publication and aborts on any subsequent movement. Recovery implementation subsequently verified and merged; see next entry.
- **Live recovery and publication (operator report plus independently observed provider state, 2026-12-12):** [PR #66](https://github.com/phucledien/mach-stack/pull/66) tested HEAD `3d7c9086ced29b2b724ec616ad18df33df32b395`, [CI 48939714418](https://github.com/phucledien/mach-stack/actions/runs/48939714418) 3/3, merged `482a840e7588d3f39c9abacdaac42a96e9c780be`, exact tree `6d2efbdd0f43d755b2405c40af6163af9396f2d6`. Operator reports negative control as expected, exact denial reconciled without another negative PUT, fresh request `eb1b1952c6b0dfe91cb04b3f36c615cd46599a52e00a0e6c17163fd68a4d57bb`, published check `150576349928`, then authorized merge PUT returned HTTP 405, exit 1. GitHub independently confirms dedicated App 6170607 completed/success on `3d3f5597a2f53b0e72d05b0910c871dfa5b1ac5d`, current synthetic `dd1e2f1b3eab984b7073ac3c049f88f7e31ee78c` has same ordered parents and tree, no checks on current synthetic, base unchanged and PR #1 open with exact approval. Precise denial cause unproven. No authorized merge. Stale claim reconciliation subsequently verified below. Full VERIFY-016d remains pending.
- **Live stale check reconciliation verified:** [PR #67](https://github.com/phucledien/mach-stack/pull/67) tested HEAD `7b5955e9e95086bbacc1f7d3998a48cf41e04709`, [CI 48957690374](https://github.com/phucledien/mach-stack/actions/runs/48957690374) 3/3, merged `4596ef453c3980a9b542ca5a8dbfab3c72fbf838`, exact tree `fff288496a51617de13417030dd05aef6d82939c`. Operator reconciliation exit 0, exact durable claim/check `150576349928` revoked, temporary token revocation confirmed, base unchanged and PR #1 open/unmerged. Independently observed provider check App 6170607, exact external ID, completed/failure on `3d3f5597a2f53b0e72d05b0910c871dfa5b1ac5d`; required checks unchanged, main `68792e0b69b3e4888ee81b021058172b74cb4a2f`. No authorized merge; no retry or ledger reset. This is observed revocation, not an atomic merge lock.
- **ADR 0012 design approved by project owner (2026-12-12):** proceed with separately versioned HEAD-bound implementation, no activation or protection migration until reviewed live proof. Keep v1 unchanged. See [HEAD-bound authorization contract](specs/head-bound-authorization.md) and [ADR 0012](docs/adr/0012-head-bound-provider-signal.md).

| P4d2c slice | Scope and exit | Status |
| --- | --- | --- |
| P4d2c.1 | Versioned HEAD-bound authorization contract: independent P4c context and policy, fresh request, permanent HEAD reservation, durable consumed claim, exact fresh revalidation, v1 separation | Verified, merged PR #68 |
| P4d2c.2 | HEAD-bound check publication/revocation: exact source and check identity, prior/active inventory, nonpassing-first, durable claims, refresh and uncertainty handling | Verified, merged PR #69 |
| P4d2c.3 | Exclusive merge controller: equivalent synthetic observations only, full freshness and authority boundary, one-shot expected HEAD and exact postconditions | Verified, merged PR #70 |
| P4d2c.4 | Full adversarial fixture suite: stale/replayed/foreign checks, contract/key/approval changes, concurrency/crash/revocation, no downgrade and no gate weakening | Verified, merged PR #71 |
| P4d2c.5 | Fresh disposable sandbox, separate migration review, real non-admin worker/source rejection and authorized exact-tree merge, complete VERIFY-016d live matrix | Plan approved; positive sandbox seeded; activation blocked |

- **P4d2c.1 implementation verified:** [PR #68](https://github.com/phucledien/mach-stack/pull/68), verified HEAD `bc0c77aba630fe6c0de289aec4cc07df510e26ba`, [CI 48959436317](https://github.com/phucledien/mach-stack/actions/runs/48959436317) 3/3 including real Docker isolation and TS/Go parity. Squash-merged `2d051c9722e80e513d4fce0ec8eebce46d9937e0`, exact tree `860743fc1c3ca8f398769b4b14a4458a21b09178`. Inactive contract/ledger primitives only, no provider writes or merge authority.
- **P4d2c.2 implementation verified:** [PR #69](https://github.com/phucledien/mach-stack/pull/69), verified HEAD `edec748c455ae4e97832daad12da38677e80ee36`, [CI 48960470227](https://github.com/phucledien/mach-stack/actions/runs/48960470227) 3/3 including real Docker isolation and TS/Go parity. Squash-merged `fbb6f50d4c8403392dc3f3b4d4ecd77e4d9020ae`, exact tree `6471f844a93022414d73e69f815bfe9690e40f8e`. [HEAD-bound publication](specs/head-bound-publication.md) fixture-verified only, no activation.
- **P4d2c.3 implementation verified:** [PR #70](https://github.com/phucledien/mach-stack/pull/70), verified HEAD `119c7236f21fe8ffe8099542f9d83e51d782d771`, [CI 48961168838](https://github.com/phucledien/mach-stack/actions/runs/48961168838) 3/3 including real Docker isolation and TS/Go parity. Squash-merged `9dea1aedc50a48a33edd84650ac40156851af7ca`, exact tree `7281ea7b350eac0f6a7c81b5067dc025d9a7215b`. [Controller](specs/head-bound-merge.md) fixture-verified, not activated.
- **P4d2c.4 implementation verified:** [PR #71](https://github.com/phucledien/mach-stack/pull/71), tested HEAD `f25d1dab869e394a0feee22b39a836446dd64d68`, [CI 48962147876](https://github.com/phucledien/mach-stack/actions/runs/48962147876) 3/3 including full verification, real Docker P4c-to-v2 controls and generated TS/Go parity. Squash-merged `29c2b933e2f5d6529d0a4673205221526549692d`, exact tree `7daef43616ba514de605e86ebaf309b18dad7291`. Local process-crash and mocked provider adversarial controls verified; no live v2 enforcement.
- **P4d2c.5a deployment plan approved and merged:** [PR #72](https://github.com/phucledien/mach-stack/pull/72), tested HEAD `c2e18c0ae157da8df6b1634d7f87bd8292284de6`, [CI 48963807619](https://github.com/phucledien/mach-stack/actions/runs/48963807619) 3/3, merged `6fdbbdbd3f4b3062452ce61daa7f72a7dbab6d86`, exact tree `f93f3b3fa0ae7afc20b3496551bd6529d64ef7f7`. Owner approved preparation only, not activation or merge.
- **P4d2c.5b1 verified:** [PR #73](https://github.com/phucledien/mach-stack/pull/73), tested HEAD `516e656070ab4e73da39aa15e00cd334911b544e`, [CI 48964512998](https://github.com/phucledien/mach-stack/actions/runs/48964512998) 3/3 including real Docker and generated parity, merged `35dfe355534a167e7afcb8caf6b72a6b80531dde`, exact tree `009783ce506b9cc91ff16a57b20f57db5b7d6518`. Offline preparation only.
- **P4d2c.5b2 partial provisioning (2026-12-12):** owner-created `fomodoro/mach-sandbox-v2-positive` ID 1493816260 independently observed empty; seeded through connector with fresh README root `5e912f2c9cb3212ac6602077871ee0a0c125fc45` and baseline `b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5`, exact reviewed tree `754d05b32882e86637fa3d406d408f74c3d73604`. No imported v1 history, force update, worker access grant, activation or live merge. Main observed unprotected; do not create candidate exercises or grant worker access before reviewed protection. [Configuration review](docs/head-bound-provisioning-preparation.md) pending. Prefer reuse of existing separate Apps and InstaBox only after exact scope/custody review. Positive repo first; remaining live matrix mandatory. HEAD-bound implementation is intended to replace v1 after full live acceptance and reviewed retirement; preserve historical records and do not rearm old ledger.
- **PR #74 verified and merged:** tested HEAD `ccd9e726dab90025a74848b40b0f2ad4aedb39ef`, [CI 48972543550](https://github.com/phucledien/mach-stack/actions/runs/48972543550) 3/3, merged `9888dd0ef0cf7d11b363a6e7b2fcd26db87d4291`, exact tree `095c8c3f5327524268b63da3b2807bafee2a98a9`.
- **Credential/bootstrap preparation (2026-12-13):** owner screenshots show verifier/merger selected both disposable repos and unchanged permissions. Fresh throwaway branch `mach-v2-bootstrap`, commit `f5ec3d72cda1814c6578ff6b4c2b599d71be9f1d`, exact baseline tree and single baseline parent, independently observed.
- **PR #75 verified and merged:** tested HEAD `062bf9b089c3c5c078f9830be6de50ab7d71c2bf`, [CI 49073597839](https://github.com/phucledien/mach-stack/actions/runs/49073597839) 3/3 including real Docker and generated TS/Go parity, merged `77718648f759cb7a63c27ce4d05964144e30c720`, exact tree `90db3e770d35788d23eb460ed6502cc28823590d`. Setup-only runner.
- **Live credential preflight passed (2026-12-13, operator-reported):** exact reviewed PR #75 revision/tree; verifier 6170607/191740991 (checks write, metadata read), merger 6170959/191749604 (contents write, pull_requests read, metadata read), worker 6191018/192262859 (contents write, pull_requests write, metadata read); each token scope `[1493816260]`, each revoked=true, exit 0, no candidate/protection writes or merge attempt. This is operator evidence, not independent token API access or provider worker-denial proof.
- **Nonpassing v2 bootstrap completed and independently observed (2026-12-13):** InstaBox at PR #75 reviewed revision reports exit 0, `evidenceIssued=false`, `baseUnchanged=true`, `mergeAttempted=false`, `verifierTokenRevoked=true`. GitHub inventory on exact throwaway HEAD `f5ec3d72cda1814c6578ff6b4c2b599d71be9f1d` confirms unique [check 150958757521](https://github.com/fomodoro/mach-sandbox-v2-positive/runs/150958757521), name `mach/trusted-evidence-head-v2`, App 6170607, external ID `mach:bootstrap:v2:f5ec3d72cda1814c6578ff6b4c2b599d71be9f1d`, completed/failure, alongside ordinary `verify` check 150951650261/App 15368 completed/success. V2 main remains `b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5`, exact baseline tree, unprotected; only main and bootstrap branch, no PRs/rulesets. V1 baseline and required sources unchanged. Reader reads succeeded per operator, full PAT scope/custody not independently proven. Source identity probe only, not signed evidence or provider enforcement. Preserve audit, do not rerun either setup command. Next: separately review exact classic protection with both source-pinned checks, independent reviewer write permission and admin/Maintain custody; no configuration activation or merge approved.
- **Classic protection configured and reviewed (2026-12-13):** owner created the main rule; independent GitHub branch read confirms protected baseline b15ecd8addb56f89a41f9086d6678bfa3ffa4ee5, exact required sources verify/App 15368 and mach/trusted-evidence-head-v2/App 6170607, enforcement everyone, zero PRs/rulesets, squash enabled and auto-merge disabled. Operator supplied complete scoped-reader REST protection snapshot and digest `21017494bb15ab951fa1249ce8d69c187c06fcce7d911b02a0e94dc41b3a8ded`; independent canonical SHA-256 recomputation from the supplied snapshot matched. Snapshot satisfies current v2 protection validator: strict checks, sole listed merger App 6170959, no users/teams, 1 approval, stale dismissal and last-push approval enabled, no review bypass/dismissal allowances present, enforce admins/block creations enabled, force pushes/deletion/lock disabled. Full protection API unavailable to connector (403); distinguish operator snapshot from independent branch read. Digest is an observed configuration pin for subsequent review, not an activated runtime target. Reviewer hnat1504 still effective read; independent human reviewer ID/write permission, privileged actor custody, full fixed GraphQL/settings read and live worker denial remain open. No candidate runner activation or live merge.
- **PR #76 verified and merged:** tested HEAD `e0c923edb712deef021ff8dcbbe0650307278abf`, [CI 49077971311](https://github.com/phucledien/mach-stack/actions/runs/49077971311) 3/3 including real Docker and generated parity, merged `98006867fe4a9d8996b559b4a884410a9adcc809`, exact tree `55a9a3bf93d6a5a5e2e97e61b0b3231a267cd29a`.
- **Reviewer access (2026-12-13):** independently observed effective `write` for `hnat1504`; immutable reviewer ID, actual complete privileged actor inventory and fixed GraphQL settings remain to be observed with scoped reader. Both sandbox baselines unchanged, v2 protected, zero candidate PRs/rulesets.
- **P4d2c.5b3a verified and merged:** PR #77, tested HEAD `a64c2e9d0b0f31df8f7535745a7f2f6e3952d00a`, [CI 49079960743](https://github.com/phucledien/mach-stack/actions/runs/49079960743) 3/3 including real Docker and generated TS/Go parity, merged `3baf4086cb26459773ca44388dbe065ddd22dd75`, exact tree `8523aafbd7a076b32b37f540d55f1e9d95ed5232`.
- **P4d2c.5b3b verified and merged:** [PR #78](https://github.com/phucledien/mach-stack/pull/78), tested HEAD `e71dab574894957d6c8b117310ac57a5f54da63e`, [CI 49081009239](https://github.com/phucledien/mach-stack/actions/runs/49081009239) 3/3 including real Docker and generated TS/Go parity, merged `821fe1c1bb0b342a2691e8d959ec745dd235e3ad`, exact tree `c13b794f167040e718c1a73e572e04a55c50247b`. Observed already merged, verified single parent and current main; no repeat merge.
- **Concrete authority review preparation (2026-12-13):** independently observed reviewer hnat1504 effective write, both protected baseline refs unchanged, exact source pins, zero v2 PRs/rulesets, bootstrap still failure. Use pinned PR #78 runner for read-only `inspect-authority`; collect immutable reviewer ID, complete collaborator inventory, fixed GraphQL settings, full protection digest and baseline reobservation. No candidate allowlist populated, no live activation. See [authority review packet](docs/head-bound-concrete-authority.md).


- **PR #79 verified and merged:** tested HEAD `fee02f6fca4fa4df2a33d76fd14c16c7f6a26058`, [CI 49083049707](https://github.com/phucledien/mach-stack/actions/runs/49083049707) 3/3 including real Docker isolation and generated parity, merged `df235037b1452f5d805ab2cea4e49dfc94bc3ae4`, exact tested/synthetic/merged tree `e6a59785a96d379f6920ea38b497824134411f82`, single parent `821fe1c1bb0b342a2691e8d959ec745dd235e3ad`.
- **Authority and control fixture preparation (2026-12-13):** operator reports read-only inspection exit 0, exact policy/digest/base/tree, reviewer 46081290, four trusted human administrators confirmed by owner, image pin and fresh Ed25519 public fingerprint installed with mode 0600. Connector observed unchanged protected main and created [positive control #1](https://github.com/fomodoro/mach-sandbox-v2-positive/pull/1) and [negative control #2](https://github.com/fomodoro/mach-sandbox-v2-positive/pull/2) from exact historical trees. Both open, only domain quote blob differs, no trusted checks on candidate or synthetic revisions, ordinary CI still settling. See [concrete authority review](docs/head-bound-concrete-authority.md#operator-evidence-and-control-fixtures-2026-12-13). Both compiled allowlists remain empty. Next: independent exact HEAD review, custody and local object preparation, reconcile ordinary CI and separately approve preflight/verify only. No activation, publication or live merge.

- **PR #80 verified and merged:** tested HEAD `44c217a320f8664eb8fea9fd0b2d98b212a556cf`, [CI 49085515815](https://github.com/phucledien/mach-stack/actions/runs/49085515815) 3/3 including real Docker and generated parity; squash `961e7772d6e701b79d43f32439df4a0b96366cbc` shares exact tested/synthetic tree `0f0bd49e4f99a33a352800b396694f03db07017c` and single parent `df235037b1452f5d805ab2cea4e49dfc94bc3ae4`.
- **Control review and ordinary CI settled (2026-12-13):** positive #1 exact HEAD approved by reviewer 46081290 (effective write independently observed); negative #2 no reviews. Both ordinary checks per candidate settled as expected, no check on either synthetic, no trusted check observed. Both PRs open and protected baseline unchanged. Proposed verification-only pin records and local object preparation instructions in [authority packet](docs/head-bound-concrete-authority.md#control-verification-preparation-2026-12-13). No compiled allowlist change; separate owner authorization and reviewed CI required before live preflight/verify. No publication, probe or merge.

- **PR #81 verified and merged:** tested HEAD `c73cd5a8909e568dd308a3b5d4f0d1f46b7bd948`, [CI 49092991749](https://github.com/phucledien/mach-stack/actions/runs/49092991749) 3/3 including real Docker and generated parity; squash `db41b575b70e3d6eda3612ec5b1eb41d14b92c66` shares exact tested/synthetic tree `7881571a6058a22f06d72c0c89e50089bba5516e` and sole parent `961e7772d6e701b79d43f32439df4a0b96366cbc`.
- **Verification-only controls (2026-12-13):** operator reports exact baseline/positive/negative local trees and workspace preparation exit 0; owner confirms trusted image provenance and authority credential custody and explicitly approves only preflight/verify for exact controls #1/#2. This candidate compiles only those two immutable records, no publication target or negative provider probes; regression tests exercise scope, pin immutability and pre-I/O refusal. Offline plan reports scope without dispatch. Full CI pending; no live control run, check publication, worker probe, revocation, sandbox merge or production activation. See [authority packet](docs/head-bound-concrete-authority.md#owner-approved-verification-only-controls-2026-12-13).

- **PR #82 verified and merged:** tested HEAD `ec3727628408137446aa9cacc53684b0959464f3`, [CI 49093884255](https://github.com/phucledien/mach-stack/actions/runs/49093884255) 3/3 including real Docker and generated parity. Squash `3e864655a9fd5f9fad381f120e2d7a6d2c58127b` shares the exact tested/synthetic tree `49cd1fc2622cbb6095d462fce417a15913e97190` and sole parent `db41b575b70e3d6eda3612ec5b1eb41d14b92c66`.
- **Live verification-only controls observed (operator report, 2026-12-13):** both exact preflights exit 0, both live verification controls exit 0; negative control build passes/test fails and evidence not issued, positive control build/test pass and signed evidence issued/verified by runner. Independent GitHub reads confirm unchanged protected base, open exact PRs and positive approval, ordinary CI outcomes, no trusted checks/statuses on either HEAD or observed synthetic. Both HEADs are spent by design; never reuse them for publication or merge. See [live control evidence](docs/head-bound-concrete-authority.md#live-verification-only-control-results-2026-12-13). Remaining full live matrix, fresh publication candidate, separate exact approvals, worker/human denial, isolated negative probe repositories and one-shot authorized merge remain pending. No publication, revocation, worker probe, sandbox merge or production activation.

- **PR #83 verified and merged:** tested HEAD `79d6099b49fe71d377aa6635e140a0528baa3d9f`, [CI 49095270342](https://github.com/phucledien/mach-stack/actions/runs/49095270342) 3/3 including real Docker and parity; squash `810ea4024590a06141fed65810e67e05594be1bb`, exact tested/synthetic tree `cf2ca44ae851c59f6547aadcc7dfcf09e9186d2c` and sole parent `3e864655a9fd5f9fad381f120e2d7a6d2c58127b`.
- **Fresh publication candidate source prepared and independently reviewed (2026-12-13):** [sandbox PR #3](https://github.com/fomodoro/mach-sandbox-v2-positive/pull/3), exact fresh HEAD `991b3e4775b9c8bb3398f1738316404b1da118e5`, tree `dd5bf08867f65b366f9457bfcf329aa113ff74fd`, single baseline parent and quote-only diff, synthetic `ef2722effd99b6079f6f2cb94c114e7cc0df4ebc` exact tree and ordered parents. Independent reviewer 46081290 approved exact HEAD; both ordinary CI checks passed. No trusted check or status observed on HEAD/synthetic. Main remains protected and unchanged. Proposed staged authorization design and local public-source fetch in [authority packet](docs/head-bound-concrete-authority.md#fresh-publication-candidate-review-2026-12-13); no new compiled stages, no local reserve, publication, probe, merge or activation. Review runner continuity and expiry before starting any one-shot verification.

- **PR #84 verified and merged:** tested HEAD `eb4a5bf1bbe13318b985d219b3eee40a95cea355`, [CI 49095712977](https://github.com/phucledien/mach-stack/actions/runs/49095712977) 3/3 including real Docker and generated parity, squash `3eb8cdba433936013bb51fa18b59349da0373fc4` shares exact tested/synthetic tree `116593e32b9e33c54db900595d5d4cc65bd9faea` and sole parent `810ea4024590a06141fed65810e67e05594be1bb`.
- **Staged positive authorization implementation (2026-12-13):** owner approved implementation for exact fresh sandbox #3 and TTL 3600000 ms, not execution. Compile exact positive capabilities once; separate private receipts for verify, publish and revoke, preserve existing worker/merge receipts and proof. Publication matches durable registration, independent expected context, signed evidence, current policy and runner pins; receipt rechecked through core refreshes. Controls unchanged, dedicated negative probes empty. Full CI pending. No live dispatch or receipt issued, no sandbox/protection/key/ledger mutation. See [authorization receipt notes](docs/head-bound-concrete-authority.md#staged-positive-authorization-implementation-2026-12-13).

- **PR #85 verified and merged:** tested HEAD `3e965189d7a824c4c2d6343a18807c96c09c899f`, [CI 49096661192](https://github.com/phucledien/mach-stack/actions/runs/49096661192) 3/3 including real Docker and generated parity; squash `8ee243114534a6a83f8e275c0f88a68634f598dd` shares exact tested/synthetic tree `0b4bea013115b0bef6411545c390cc893c38f058` and sole parent `3eb8cdba433936013bb51fa18b59349da0373fc4`.
- **Positive end-to-end disposable lifecycle observed (2026-12-13):** separately approved one-shot verify, publish, worker probes and controlled merge on sandbox #3. Operator reports signed evidence issued and reverified, exact trusted check published, Worker App protected-push HTTP 422 and merge HTTP 405, settled proof and temporary token cleanup, then authorized squash merge. Independent GitHub observations confirm exact check 151034424159 (App 6170607), unchanged base/open PR after denials, equivalent synthetic regeneration, then PR merged by mach-merger[bot] at 11:25:26Z before expiry 11:27:15.734Z, protected main `7595f6a6edf6386ead2357f822313f6735e04f75`, exact tree `dd5bf08867f65b366f9457bfcf329aa113ff74fd` and single original baseline parent. See [positive lifecycle record](docs/head-bound-concrete-authority.md#positive-end-to-end-lifecycle-results-2026-12-13). Local durable receipts, denial responses and token revocation remain operator-reported; provider postconditions independently observed. Positive repository/ledger spent; do not rearm, reuse or change its pins. No production activation. Full VERIFY-016d remains open, including actual human-worker denial and dedicated missing-check/wrong-source/stale/replay/revocation/race/fault experiments. Next separately approve source/provisioning plan and exact identities for dedicated negative cases; no probes or mutations authorized by this record.

- **PR #86 verified and merged:** exact HEAD `992df11059fec455ba22f06b1bc5166677102dc5`, [CI 49103860606](https://github.com/phucledien/mach-stack/actions/runs/49103860606) 3/3 including real Docker and parity; squash `68270cec7c05640a3b3b07e51b4ba238cdab36ee` with exact tested tree `89a78f29bee27021ed935edd28f0f555a174bb8f`.
- **Dedicated negative preparation:** [source manifest and authority provisioning plan](docs/head-bound-negative-provisioning-plan.md) records exact 12-file baseline and one-blob positive candidate for missing-check/source-spoof. New repository identities not available (404); owner creation/access required. Existing negative runner uses shared App pins and lacks separate execution receipt; review case-specific authority and receipt implementation before allocating any negative live pins. Positive repository and ledger remain spent. No protection mutation, live denial probes, credential actions or activation.

P4e/public MVP remain gated on full live safety and liveness. No production protection change.

Handoff rule: inspect live main and open PRs first, follow the first incomplete product slice, update this roadmap and evidence in reviewed changes, and merge only the verified head. No previous chat is required.

## Release plan

The twelve-week schedule is an illustrative planning envelope for a solo engineer assisted by coding agents, not a release commitment. Phase gates take precedence over dates. Overlap is optional and depends on capacity.

| Release | Focus | Indicative weeks | Exit outcome |
|---|---|---|---|
| v0.1.x | Stabilize foundation | 1 | Reproducible starter and CI |
| v0.2 | Mach Create | 1–2 | Verified generated backend project |
| v0.3 | Mach Architect | 3–4 | Reusable architecture enforcement |
| v0.4 | Mach Verify | 4–6 | Fail-closed verification and evidence; MVP |
| v0.5 | Mach Spec | 6–7 | Requirement traceability |
| v0.6 | Composable capabilities | 7–9 | PostgreSQL and verification integrations |
| v0.7 | Application presets | 9–10 | Next.js and Worker |
| v0.8 | Mach Harness | 10–11 | Model-independent task integration |
| v1.0 | Stable public release | 12+ | Stable contracts, security review, adoption evidence |

## v0.1.x — Stabilize foundation

The reference starter exists on main. The technical exit gate was verified on commit `172f997f43bc34cf7094994d4441ea196fd9b8af` in [Verify run 48087816736](https://github.com/phucledien/mach-stack/actions/runs/48087816736): Node 22 and 24 jobs both passed frozen install, compiler parity, full verification, both demos and the unchanged-lockfile check. Broader lint/format enforcement remains an open, separate policy change.

- [x] Domain-first reference architecture and executable Orders/Pricing example.
- [x] Architecture handbook, initial ADR, example specification and agent task template.
- [x] Complete the Bun-first migration (Bun 1.4.5, TS 7.0.2, isolated TS6 AST compatibility API, Biome 2.6.10); verify compiler parity, unchanged tests and Node 22 portability.
- [x] Generate and commit `bun.lock`; require frozen installs in CI.
- [x] Benchmark the previous and new toolchains using matched clean and warm workloads; [publish raw results](docs/benchmarks/toolchain.md).
- [ ] Expand Biome lint and enforce formatting after reviewing the baseline (separate policy change; preserve existing rules in the deprecation fix).
- [x] Verify a clean clone on Node.js 22 and 24 (CI matrix).
- [x] Confirm remote CI succeeds on the merged foundation commit (evidence above).
- [x] Add permanent positive and negative architecture-check fixtures (19 cases).
- [x] Document implemented behavior separately from illustrative patterns and limitations (README, architecture handbook and [foundation evidence](docs/foundation-evidence.md)).

**Exit gate:** a fresh clone passes `bun install --frozen-lockfile`, `bun run verify` and `bun run demo` without hidden local prerequisites. Architecture violations are rejected by automated negative controls. Record actual evidence in the verification report.

## Cross-cutting foundation — Polyglot monorepo

See [ADR 0003](docs/adr/0003-polyglot-monorepo.md) and [language adapter contract](specs/language-adapters.md). This is a prerequisite for extending Create, Architect and Verify, not a new runtime framework.

- [x] Verify physical migration on the full Node 22/24 and Go CI matrix, including packed generator parity and clean lockfile. [PR #27 verification](https://github.com/phucledien/mach-stack/actions/runs/48203431003) passed all three jobs before squash merge.
- [ ] Formalize versioned language/adapter identity and supported preset/capability combinations in manifests; preserve the default TypeScript invocation and fail closed on unsupported combinations. First slice: [built-in metadata v1](specs/language-adapters.md#built-in-metadata-contract-v1-first-slice) validates both planners and rejects unsupported selections; [trusted registry](specs/language-adapters.md#trusted-language-registry-second-slice) centralizes deterministic selection in the second slice. Generalized capability composition and integration remain open.
- [x] Separate native dependency observation from shared policy evaluation; retain TypeScript-specific checks and document Go coverage gaps. [PR #33 CI](https://github.com/phucledien/mach-stack/actions/runs/48212206869) passed; merged into main.
- [ ] Define versioned adapter conformance fixtures, gate discovery, native toolchain constraints and diagnostic normalization.
- [ ] Define a single command registry for setup/dev/build/fmt/lint/test and generated CI; required verification must derive from trusted policy, not a worker-editable command alone.
- [ ] Distribute pinned, checksum-verified CLI and adapters without requiring a JS runtime in generated Go/Rust projects; until then checkout-local tooling needs Node.
- [ ] Add dependency-aware affected CI only after full verification is stable; shared protocol/policy/core changes and releases run all relevant jobs. Unknown paths fall back to full checks.

### Implementation order

1. Built-in adapter metadata schema, validation and conformance ([PR #28](https://github.com/phucledien/mach-stack/pull/28), [all three CI jobs passed](https://github.com/phucledien/mach-stack/actions/runs/48204503625)).
2. Extract the trusted built-in registry and deterministic selection from Create ([PR #29](https://github.com/phucledien/mach-stack/pull/29), [CI passed](https://github.com/phucledien/mach-stack/actions/runs/48207505373)).
3. Strict TypeScript foundation, structural self-enforcement, exports and distribution audit — complete (Slices A–G below).
4. Complete the shared policy protocol (versioned observations, explicit coverage, safe policy composition and conformance; native dependency observation already decoupled in Slice D).
5. Implement the universal native command registry and doctor (without executing untrusted config).
6. Resolve required verification gates from independent policy and selected language/preset/capabilities.
7. Unified CLI and cross-language conformance; standalone distribution is a separate release gate.

### Core TypeScript migration

- [x] Slice A: preset SDK, registry, built-in catalog and language planners, typed input/output contracts, dual compiler gate and negative type fixtures. [PR #30 CI](https://github.com/phucledien/mach-stack/actions/runs/48208368219) passed; merged into main.
- [x] Slice B: Create filesystem/generation orchestration through typed I/O ports and Mach Spec validation/mapping, with shared Verify gate manifest normalization; retain thin compatibility entrypoints. [PR #31 CI](https://github.com/phucledien/mach-stack/actions/runs/48209718314) passed; merged into main.
- [x] Slice C: Mach Verify typed runner/result orchestration, profile resolution, receipt issuance/checking, artifact selection and budgets, tool observations and local-scope policy. Node process/filesystem/Git/hash adapters retain native I/O. [PR #32 CI](https://github.com/phucledien/mach-stack/actions/runs/48210558911) passed; merged into main.
- [x] Slice D: Mach Architect typed shared policy, evaluation/cycle graph, diagnostics, baseline, TypeScript observation orchestration and Go package observation. Split native AST/Go discovery and hash/encoding adapters. Standalone TS checker now ships its reviewed modules together. [PR #33 CI](https://github.com/phucledien/mach-stack/actions/runs/48212206869) passed; merged into main.
- [x] Slice E: migrate native Node I/O adapters and CLI authored source to strict TypeScript, including filesystem, process, Git, crypto and compiler adapters. Adopt real platform typings; retain .mjs only for necessary compatibility wrappers, bootstrap or compiled distribution, not untyped core/native logic.
  - [x] E1: Create and Verify native implementations and CLI, pinned Node 22 typings, strict compiler gate and existing compatibility entrypoints. [PR #34 CI](https://github.com/phucledien/mach-stack/actions/runs/48215113129) passed; merged into main.
  - [x] E2: Architect and Spec native adapters and CLI, typed TS compiler traversal and generated-checker packaging. [PR #35 CI](https://github.com/phucledien/mach-stack/actions/runs/48218048559) passed; merged into main. Build/package/benchmark bootstrap scripts remain explicit exceptions; review during Slice G.
- [x] Slice F: dogfood Mach architecture on its own tooling. F1: [self-architecture policy](specs/self-architecture.md), exact source inventory, role/cross-package import checks, native import allowlist, purity heuristics, cycles and compatibility wrapper checks in full CI. [PR #36 CI](https://github.com/phucledien/mach-stack/actions/runs/48222839226) passed; merged. F2a: Verify structural zones, typed ports and pure public source facade. [PR #37 CI](https://github.com/phucledien/mach-stack/actions/runs/48223423423) passed; merged. F2b: Create and Preset SDK structural boundaries, pure SDK API and concrete catalog in Create wiring. [PR #38 CI](https://github.com/phucledien/mach-stack/actions/runs/48224864617) passed; merged. F2c: Architect and Spec structural zones, pure observer contracts, isolated native file readers and generated-checker layout. [PR #39 CI](https://github.com/phucledien/mach-stack/actions/runs/48225475361) passed; merged. Package export maps are Slice G. No baseline suppression or claim of proof of purity.
- [x] Slice G: consolidate strict tooling tsconfigs, package APIs, compatibility and distribution build. G1: explicit workspace export maps, named public imports, a canonical tooling tsconfig and export-boundary controls. [PR #40 CI](https://github.com/phucledien/mach-stack/actions/runs/48226125108) passed; merged. G2: [foundation exit audit](docs/foundation-evidence.md#polyglot-foundation-exit), explicit compatibility inventory, full tooling compiler coverage, revision-bound Create archive and CI artifact. [PR #41 CI](https://github.com/phucledien/mach-stack/actions/runs/48227531152) passed; squash-merged at `0b73132`. Unified standalone Mach distribution remains a separate release gate; no new language support. Require full authored tooling typecheck in CI. No blanket any, @ts-nocheck or extension-only renames. Keep runtime schemas and existing verification gates; bootstrap scripts and test harnesses may remain .mjs.

**Exit gate:** source-owned standalone TypeScript and Go projects can be generated, built and independently verified; language-specific coverage and tool prerequisites are published. No weakening of existing gates.

## v0.2 — Mach Create

**Goal:** turn the starter into a deterministic project generator.

**Status: implemented core, public release pending.** The workspace migration moved the reference app to `examples/typescript/ecommerce` without changing its behavior or root commands. First resolver slice: [preset resolution contract](specs/preset-resolution.md) and pure resolver under `packages/preset-sdk/src`. The [built-in backend implementation](specs/backend-generation.md) exercises a checkout-local CLI and a generated project smoke test. Built-in manifests are validated against a versioned schema and compose files and required verification checks. A checksum-verified local npm tarball carries the reviewed templates and runs outside the checkout (PR #41 evidence above). Public distribution, general capability templates and module generation remain open. Do not mark the milestone complete until the exit gate passes.

- [x] Migrate to a Bun workspace monorepo; retain the current application in `examples/typescript/ecommerce` and preserve its tests.
- [x] Define and validate versioned built-in preset manifests.
- [ ] Generalize capability manifests and supported composition (P5).
- [x] Resolve dependency DAGs in stable order; reject cycles, missing dependencies, incompatible versions and conflicts.
- [x] Generate files deterministically; protect against path traversal, symlink escapes, unexpected overwrites and untrusted executable templates.
- [x] Implement base architecture and backend application preset.
- [x] Write `mach.config.json` and `mach.lock.json` with resolved versions and artifact hashes.
- [x] Provide non-interactive Create CLI options for name, language and preset.
- [ ] Add interactive prompts and module archetypes after the core works.
- [x] Test generator repeatability, conflict handling and clean generated-project builds.

Proposed commands:

```sh
npx create-mach marketplace --preset backend
mach generate module orders --kind aggregate
mach generate module payments --kind stateful
```

### Preset model

Project = base architecture + language adapter + application preset + optional capabilities + verification profile.

- Base: domain boundaries, strict types, standard commands and architecture checks.
- Application preset: framework-specific entrypoints, runtime conventions and applicable verification.
- Capability: source files, dependencies, policies, tests, documentation and verification gates.
- Module archetype: simple, CRUD, aggregate, stateful, integration or workflow.

Each preset declares its ID, version, kind, dependencies, compatibility, generated files, policy contributions and verification requirements. Rules merge without silently weakening base constraints. Unknown or conflicting contributions fail validation.

**Exit gate:** identical normalized inputs and pinned versions produce identical source artifacts; invalid configurations and unsafe writes are rejected; a generated backend project installs, builds and passes verification in a clean environment.

**Defer:** remote registries, executable third-party plugins, custom template languages and LLM integration.

### TypeScript and Go generation

- [x] Keep the TypeScript backend as the default, with its existing preset composition and output.
- [x] Add a separate built-in Go planner with native build/test and shared Architect/Verify entry points. See [CREATE-011](specs/backend-generation.md#go-backend-generation-create-011).
- [ ] Unify language compatibility metadata across preset catalogs before adding third-party or additional built-in language planners.

## v0.3 — Mach Architect

**Goal:** make architecture enforcement reusable independently of project generation.

**Status: implemented checkout-local core; stable cross-language protocol and distribution pending.** The [checker](specs/architect-core.md) exposes the starter checker and a JSON graph for an explicit source root. Compiler-aware resolution is opt-in through an explicit tsconfig. Declarative layer rules, reviewed baselines and a narrow Go package-graph proof exist; a stable adapter protocol remains open.

- [x] Extract reusable private workspace checker package with a pure core API and native adapters.
- [ ] Publish/distribute a supported standalone checker (P4/P8).
- [x] Resolve TypeScript imports/exports, aliases, re-exports and applicable type-only/runtime edges using compiler-aware resolution.
- [x] Implement cycle detection, public module boundaries, composition-only wiring and declarative layer rules.
- [x] Add conservative checks for known impurity patterns; explicitly document unsupported dynamic cases.
- [x] Emit diagnostic IDs and locations in JSON/text, with policy/remediation explanations via explain.
- [ ] Normalize diagnostic coverage and contract across adapters (P1).
- [x] Export dependency graphs as JSON, Mermaid and DOT.
- [x] Support non-destructive adoption and a reviewed architecture-debt baseline for existing repositories.
- [x] Add positive/negative fixtures for implemented checker rules and baselines.
- [ ] Extend adversarial and cross-language conformance coverage (P1/P4).

```sh
mach architect check
mach architect graph --format mermaid
mach architect explain ARCH-001
mach doctor
mach init --existing
```

**Exit gate:** independently usable on a TypeScript repository not created by Mạch; deterministic output; alias-aware fixtures; new violations fail checks even when existing debt is baselined. Static analysis is not a sound purity proof or a security sandbox.

## v0.4 — Mach Verify (MVP)

**Goal:** unify deterministic verification tools and produce revision-bound evidence.

**Status: implemented checkout-local verification core; public MVP pending.** The [checkout-local evidence](docs/verify-mvp-evidence.md) covers a generated TypeScript backend outside the source tree, a clean pinned receipt, a compiler-legal architecture violation rejected by Verify, stale-receipt rejection, and the reference Go strict proof. Public distribution and automatic preset integration remain open.

- [x] Define a versioned verification protocol and gate configuration.
- [x] Run configured tools with explicit exit codes, timeouts, cancellation, log capture and bounded output.
- [x] Distinguish passed, failed, skipped, timed out and infrastructure error results.
- [x] Implement explicit minimal, standard and strict profiles with independently declared required gate IDs.
- [x] Derive the required gate plans automatically from reviewed built-in preset selections (P3a/P3b; open capabilities remain P5).
- [x] Export structured diagnostics, artifact hashes and evidence reports.
- [x] Bind local evidence to the pinned Git revision, clean worktree snapshots, effective gate plan and profile; optionally check explicitly declared input digests and tool versions.
- [x] Support changed-scope checks for local feedback, not as a substitute for full required merge checks.
- [x] Test stale evidence, missing gates, timeouts and tampering scenarios.

The planned profile/capability matrix below is not a list of shipped integrations.

| Gate | Minimal | Standard | Strict |
|---|---|---|---|
| Type checking, architecture, unit tests | Required | Required | Required |
| Contract, integration, acceptance | Preset-dependent | Required where applicable | Required where applicable |
| Property testing | Optional | Optional | Required for declared critical invariants |
| Security scanning | Optional | Required where applicable | Required where applicable |
| Mutation testing, formal models | Optional | Optional | Risk-based |

Illustrative public CLI, not the current checkout-local invocation:

```sh
mach verify
mach verify --profile strict
mach verify --changed
mach verify --format json
mach evidence export
```

**Exit gate:** a required gate cannot pass by being skipped, missing, stale or failed. Verification does not itself grant merge permission. CI and repository protection enforce approval policies independently of implementation workers.

**Public MVP:** Create + Architect + Verify. Ship the TypeScript-first MVP once these work for both generated and existing TypeScript projects. The Go compatibility proof is not a claim of feature parity.

## v0.5 — Mach Spec

**Status:** implemented schema and mapping validation; traceability lifecycle pending.

**Goal:** link approved requirements and invariants to executable checks without replacing existing specification authoring tools.

- [x] Define a lightweight, versioned requirement/invariant schema and stable IDs; [validate Orders from a checkout](specs/mach-spec.md).
- [x] Map requirements to test IDs and verification gates using [explicit catalogs and mappings](specs/mach-spec.md#requirement-to-check-links).
- [x] Validate references, duplicate IDs and missing mappings in complete mode.
- [ ] Validate critical requirement revisions and stale mapping/evidence (P5).
- [ ] Generate a traceability coverage report and requirement diff.
- [ ] Invalidate related evidence when requirements, implementation or verification configuration change; default conservatively if impact cannot be determined.
- [ ] Document integration with external spec-driven workflows such as Spec Kit and OpenSpec.

```sh
mach spec validate
mach spec coverage
mach spec diff
mach spec trace REQ-ORDER-001
```

**Exit gate:** missing or stale required verification mappings block the applicable gate. Traceability coverage is not a correctness proof: reviewers must still assess whether tests actually express the requirement.

## v0.6 — Composable capabilities

**Goal:** make integrations reusable without creating a cross-product of full templates.

**Design:** [Open capability protocol (CAP-001–007)](specs/capabilities.md). Built-in, community and project-local capabilities share a contract; developer/agent-authored integrations must not require a core release. Prioritize local extensibility over a large built-in catalog. Execute P5 only after P4 protection prerequisites; conformance is not authorization.

### P5 implementation order

| Slice | Deliverable | Acceptance |
|---|---|---|
| P5a | Universal versioned capability contract | Bounded schema, exact identity, compatibility and reference validation |
| P5b | Capability SDK and conformance suite | Authoring scaffold and deterministic positive/negative fixtures |
| P5c | Local capability registration | Novel local capability without core edits; independent approval of exact digest and transition |
| P5d | Dependency and non-weakening composition | Deterministic dependency closure; retain existing gates and policies; conflicts fail closed |
| P5d2 | Semantic contract diff | Deterministic effective policy/gate comparison; equivalent, strengthening, weakening, mixed and unknown; conservative spec/test review |
| P5e1 | Contract transition lifecycle | Exact-content review and approvals, independent old/new obligations, explicit weakening authorization, stale evidence invalidation and compare-and-swap activation |
| P5e | Existing-project migration, dry-run, upgrade/removal | Ownership/preconditions, explicit weakening authorization, stale evidence invalidation and failure recovery |
| P5f | PostgreSQL and property testing references | Actual infrastructure and seeded invariant tests, isolated generated and migrated project E2E |
| P5g | External capability distribution | Explicit immutable acquisition and independent authorization; no automatic remote execution |

Spec coverage/diff and requirement revision invalidation remain P5 exit requirements; coordinate with P5d2/e1/e and do not defer them silently. [Contract transitions](specs/contract-transitions.md) apply to ordinary project contracts as well as capability upgrades. P4c/d reserve identities and reject unsupported transitions rather than silently accepting changed contracts. P5g is distribution of reviewed artifacts, not a hosted marketplace.

### Reference integration priorities

| Capability | Priority | Acceptance focus |
|---|---|---|
| PostgreSQL + Drizzle | P0 | Migration tests, real database constraints, concurrent transactions |
| Property testing | P0 | Reproducible failures, domain invariants |
| Agent harness starter | P0 | Task template and evidence conventions |
| Transactional outbox | P1 | Atomic state/event writes, duplicate delivery and recovery |
| SQLite | P1 | Local persistence and adapter contracts |
| Authentication | P1 | Typed session and authorization tests |
| Observability | P1 | Structured logs and tracing |
| Redis | P2 | Cache/coordination failure behavior |
| Deterministic simulation | P2 | Virtual time, controlled scheduling, fault replay |
| Formal models | P2 | Risk-based Quint/TLA+ models and model-to-code traceability |

- [ ] Implement capability resolution, composition and supported-combination fixtures.
- [ ] Provide preview/dry-run and explicit conflict diagnostics for additions.
- [ ] Prevent overwriting user-owned business code; track generated artifacts and ownership.
- [ ] Verify generated combinations in isolated environments with real infrastructure where required.
- [ ] Separate production cryptographic randomness from seeded simulation randomness.

```sh
mach add postgres
mach add property-testing
mach add outbox
mach verify
```

**Exit gate:** independently verify the full local capability lifecycle, including a novel capability without core changes, non-weakening composition, unauthorized-change rejection, reference integrations and stale evidence invalidation. Release only explicitly supported, tested combinations. Lower-priority integrations are optional follow-up work, not blockers for the initial capability release.

## v0.7 — Application presets

- [ ] Backend: mature the first-class HTTP service preset and order management reference.
- [ ] Next.js: feature-oriented UI, server/client boundaries, server-side modules, accessibility and Playwright acceptance tests; reference SaaS dashboard.
- [ ] Worker: job lifecycle, retries, idempotency, leases, recovery and simulation-ready runtime; reference durable scheduler.
- [ ] Test supported preset/capability combinations in a clean CI matrix with negative architecture controls.
- [ ] Document deployment and failure modes for each reference app.

Later: library/SDK, CLI and local-first application presets, each with appropriate compatibility, deterministic output or offline/sync verification.

**Exit gate:** Backend, Next.js and Worker are independently usable, documented and pass their required build and verification gates. Avoid claiming support for untested combinations.

## v0.8 — Mach Harness

**Goal:** expose a model-independent SDLC interface to external coding agents and orchestrators without owning their runtime.

- [ ] Define task contracts: intent, scope, requirement IDs, dependencies, risk, required checks and retry budget.
- [ ] Assemble scoped context from module public APIs, specs, ADRs and relevant policies.
- [ ] Validate candidate diff against approved scope and protected paths.
- [ ] Validate verification evidence against candidate revision and current policy.
- [ ] Provide structured diagnostics for repair loops and risk-based review/approval requirements.
- [ ] Document an external agent integration and a human-driven equivalent.
- [ ] Test unauthorized changes to acceptance tests, CI policy and task scope.

```sh
mach task create ORD-001
mach task context ORD-001 > context.md
mach task validate ORD-001
mach task verify ORD-001 --format json
```

**Exit gate:** an external agent can implement and verify a scoped task through documented CLI contracts; unauthorized changes or invalid evidence block eligibility. High-risk release and security decisions retain appropriate independent human gates.

## Language expansion — after the TypeScript MVP

| Milestone | Scope | Exit gate |
|---|---|---|
| Go first-class | Deep module backend/worker, native lint, race and integration gates, package/AST analyzer | Generated Go project runs native CI and full Mach-required gates without Node/Bun in the application environment |
| Rust candidate | CLI/backend/worker, Cargo, rustfmt, Clippy, module/crate analyzer | Positive and negative adapter conformance; independent generation/build/test and architecture verification |
| Swift candidate | SwiftPM library/server first; iOS/macOS application presets later | Native target-aware verification and documented macOS runner requirements |

Add one language at a time. Do not claim unsupported combinations or force TypeScript directory conventions onto native projects. Existing Go proof is a starting point, not a production-complete adapter.

## v1.0 — Stable public release

- [ ] Stabilize manifest, architecture policy and verification protocol formats.
- [ ] Document compatibility, migration, deprecation and upgrade policies.
- [ ] Verify deterministic generation and controlled tooling upgrades; preview diffs and reject conflicts.
- [ ] Maintain Backend, Next.js and Worker presets with published compatibility matrices.
- [ ] Publish documentation, contributing guidelines, security reporting guidance and real-world examples.
- [ ] Run generator, filesystem, dependency, plugin-boundary and verification-integrity security review.
- [ ] Publish benchmark methodology, raw results, limitations and reproducible fixtures.
- [ ] Validate adoption on real projects; resolve critical issues before stable release.
- [ ] Check package name availability and publishing ownership before publishing.

Proposed packages: `create-mach`, `@mach-stack/core`, `@mach-stack/architect`, `@mach-stack/verify`, `@mach-stack/spec`, `@mach-stack/preset-sdk`. Names and publication are not yet confirmed.

## Repository layout

The language folders are the ownership boundary; existing package names remain stable. The following combines the migrated layout and explicitly planned directories (marked later).

```text
mach-stack/
├── packages/
│   ├── create-mach/          # shared generation and asset I/O
│   ├── preset-sdk/           # manifest resolution and composition
│   ├── mach-architect/       # shared pure policy, native adapters and CLI
│   ├── mach-verify/          # shared gate runner and evidence
│   ├── mach-spec/            # requirements and traceability
│   ├── cli/                 # later: unified public CLI
│   └── harness/             # later: task integration
├── languages/
│   ├── typescript/
│   │   ├── adapter/
│   │   ├── presets/
│   │   ├── templates/
│   │   └── capabilities/    # later
│   ├── go/
│   │   ├── adapter/
│   │   ├── presets/         # later: shared manifest format
│   │   └── capabilities/    # later
│   ├── rust/                # later
│   └── swift/               # later
├── protocols/               # contract schemas; observation protocol next
├── policies/                # self-architecture and compatibility policy; shared composition next
├── examples/
│   ├── typescript/ecommerce/
│   └── go/backend/
├── verification/            # cross-language conformance and regression fixtures
├── specs/
├── docs/
├── harness/
├── .github/workflows/
├── AGENTS.md
├── ROADMAP.md
├── package.json
└── bun.lock
```

Bun workspaces cover TypeScript packages and examples only. Go modules and future Cargo/SwiftPM workspaces remain native and independently versioned. Do not add empty packages, a universal build system, or a remote adapter registry prematurely. Generated application source remains developer-owned.

## Benchmark plan

**Question:** does Mạch improve coding-agent outcomes rather than simply generating more code?

Compare a conventional TypeScript starter (comparable features, tests and instructions) with a Mạch-based starter using matched tasks, models, budgets, execution environments and independent acceptance tests. Repeat runs, report uncertainty and include failures. Use ablations for deep modules, typed domain, architecture rules and verification separately.

| Metric | Proposed target (not measured) |
|---|---|
| First-pass acceptance | +15 percentage points |
| Architecture violations | At least 80% reduction |
| Human intervention | At least 30% reduction |
| Escaped defects | Lower than control |
| Cost per accepted task | No material increase |
| Architecture scan latency | Under 2 seconds on a documented 1,000-file fixture and hardware |
| Preset verification | 100% of declared supported combinations |
| Critical gate bypass | Zero in the defined adversarial fixture suite |

Report lead time, retries, token/cost consumption and test quality in addition to the headline metrics. A zero-bypass test result is not proof of universal security.

## Execution policy

1. Work on the first incomplete prerequisite milestone; do not start later phases merely because they are more interesting.
2. Write a scoped task and acceptance criteria before implementation; use small reviewable changes.
3. Maintain architecture ADRs for consequential decisions.
4. Verify positive and negative controls, protect independent acceptance checks, and retain evidence for the candidate revision.
5. A milestone is complete only when its exit gate is met and supporting evidence is available. Update this roadmap in a reviewed change.
6. Never weaken specs, verification or CI to achieve a green result. Escalate genuine conflicts or risk-sensitive decisions.
7. Keep the reference example working during tooling changes.

Suggested effort allocation: architecture 30%, verification 30%, presets/developer experience 20%, specs 10%, agent integration 10%.

## Deferred beyond the MVP

Multi-agent orchestration, custom LLM runtimes, hosted dashboards, remote plugin marketplaces, custom languages, automatic formal proof generation, full distributed deterministic simulators, unprioritized additional programming languages and automatic architecture migration. Revisit only when real adoption evidence justifies the cost.

---

**Mạch should make software engineering more reliable regardless of which coding agent you use.**


