# Mach Verify: required command gates

VERIFY-001: A trusted version-1 manifest explicitly lists 1–64 required gates.
Each has a unique lowercase ID, literal `argv` (executable followed by arguments),
a slash-separated project-relative `cwd` (`.` for the root), and a timeout in
milliseconds from 1 to 120000. Unknown fields, duplicate IDs, empty lists and
unsupported versions are input errors. The manifest path is resolved from the
invoking shell, and each gate's working directory is resolved from `--root`.
A missing directory or a symlink resolving outside the project root is a gate
infrastructure error. No config discovery, shell expansion, or remote plugins
are involved.

VERIFY-002: Run gates in manifest order and return a version-1 JSON report.
Distinguish `passed`, `failed` (nonzero or signalled),
`timed-out`, and `infrastructure-error` (for example command missing).
Only all passes give a successful aggregate. CLI exit 0 means all passed, 1
means a required gate did not pass, and 2 means usage or input error, without a
report. Standard output and standard error are separate captured fields; each
preserves the first 64 KiB and declares whether it was truncated. Output may
contain whatever the command prints and is not redacted. A timeout kills the
process group on macOS/Linux where supported; a detached grandchild can escape
that group. This is a timeout for trusted local commands, not a process sandbox.

The example runs native TypeScript and Go commands and returns the same report:

```sh
bun install --frozen-lockfile
node packages/mach-verify/src/cli.mjs --root . --gates verification/verify/native-gates.json
```

Use the pinned [Go example toolchain](../examples/go/backend/README.md), Bun and
Node from the main README. This adds a proof gate in CI without replacing
existing checks. Run only manifests and executables you trust; commands inherit
the invoking process environment and OS permissions and may write files. Keep
the required gate config under review. Without the opt-in below, this report describes an invocation,
not revision-bound or signed evidence. Artifact hashes and provenance remain
later slices.

## Revision-bound local receipt

VERIFY-003: `--expected-head` opts into a receipt for exactly one full Git commit
ID and the normalized gate manifest. The root must be the Git worktree root.
Tracked/staged/untracked changes, submodules and hidden index flags
(`assume-unchanged` and `skip-worktree`) are rejected. Git is checked before
and after execution. If HEAD or cleanliness changes, exit 2 without a receipt.
Keep the receipt outside the repository so it does not dirty the checkout.

```sh
head="$(git rev-parse HEAD)"
receipt="$(mktemp)"
trap 'rm -f "$receipt"' EXIT
node packages/mach-verify/src/cli.mjs --root . --gates verification/verify/native-gates.json \
  --expected-head "$head" > "$receipt"
node packages/mach-verify/src/cli.mjs --root . --gates verification/verify/native-gates.json \
  --expected-head "$head" --check-receipt "$receipt"
```

Validation does not rerun gates. It requires the same clean, pinned commit and
the same gate definitions in order, along with a complete passing report and
matching digest. Failed invocations can emit receipts for diagnosis with exit
1; they cannot be validated as passing. Plain invocation reports remain
unchanged without the flags.

The receipt is a local consistency record, not signed or tamper-proof. A digest
can detect accidental edits; someone who controls the report can recompute it.
Cleanliness is checked at two Git snapshots, not continuously. It does not
track ignored files, transient changes restored before the second snapshot,
external dependencies, the full environment, or tool/artifact provenance.
Independently protect the CI gate plan and the path that produces trusted evidence.

## Required gate profiles

VERIFY-004: An independent, trusted version-1 requirements file declares
`common` gate IDs and additive `profiles.minimal`, `profiles.standard`, and
`profiles.strict` lists. Supply both `--requirements` and `--profile`, or neither.
Minimal requires common plus minimal. Standard adds its list to minimal; strict
adds its list to standard. Common, standard and strict lists must not be empty.
IDs cannot repeat between groups. Unknown profiles and missing required IDs
fail before any command starts. A gate outside the chosen profile is not run;
the chosen gates retain their order in the executable manifest.

```sh
node packages/mach-verify/src/cli.mjs --root . \
  --gates verification/verify/profile-gates.json \
  --requirements verification/verify/profile-requirements.json --profile strict
```

This example requires native TypeScript checking and Go compilation in every
profile, Go tests from standard upward, and the Go architecture check in strict.
These are repo choices, not built-in language rules. A manifest cannot remove a
gate ID pinned by that requirements file. The checker does not establish that
a command with that ID does the right thing; independently protect both configs
and the CI invocation. Existing CI jobs are not replaced.

Receipt mode records the profile name, normalized requirements digest and
effective executable manifest digest. Validation must use the same profile and
requirements (including groups not selected) and complete passing results for
every selected gate. Omission of the profile flags cannot validate a profiled
receipt. Unprofiled reports and receipts remain compatible.

## Cancellation

VERIFY-005: While running gates or issuing a receipt, the CLI handles SIGINT
(e.g. Ctrl+C in a terminal) and SIGTERM. Library callers can pass an AbortSignal
as `runGates(root, manifest, { signal })` or as the fifth argument's `signal`
option to `issueReceipt`. Already completed results are preserved. If a gate
is active, it is `canceled` and keeps its output captured up to that point.
Selected gates not yet started are `skipped` (including every gate for an
already-aborted signal). Both have null exit code and signal. The report fails
with exit 1; cancellation never supplies passing receipt evidence. Receipt
issuance still enforces the Git cleanliness and revision checks.

Cancellation uses the same immediate stop as a timeout: SIGKILL to the process
group on macOS/Linux where supported, or a direct child kill on Windows. A
descendant outside that group may survive, and already completed side effects
are not undone. The runner does not wait for cleanup or promise to capture
output that had not reached it when cancellation was handled.

## Artifact checksums

VERIFY-006: In receipt mode, repeat `--artifact <file>` to record SHA-256 and
byte length for up to 16 explicitly named files after all selected gates pass.
Use project-relative portable paths with slash separators, letters, digits,
underscores, hyphens and dots (not a leading or trailing dot in a segment).
Absolute paths, traversal, hidden segments (including Git metadata), Windows
device names, globs, case-insensitive duplicates, links and non-regular files
are rejected. Limits are 32 MiB per file and 128 MiB total. The receipt stores
sorted paths, sizes and digests, not file contents. A failed or canceled run
has no artifact checksums and cannot validate.

Supply the same paths when validating, in any order. Validation does not
rerun gates or trust a path supplied only by the receipt. It rehashes the
requested files; missing files, changed bytes or a different path set fail
validation. Receipts without artifact evidence behave as before.

For example, from the clean checkout root, build a Go server into the ignored
root `dist/` folder. This does not publish the binary:

```sh
mkdir -p dist
root="$(pwd)"
(cd examples/go/backend && go build -buildvcs=false -o "$root/dist/quote-server" ./cmd/server)
head="$(git rev-parse HEAD)"
receipt="$(mktemp)"
trap 'rm -f "$receipt"' EXIT
node packages/mach-verify/src/cli.mjs --root . \
  --gates verification/verify/native-gates.json --expected-head "$head" \
  --artifact dist/quote-server > "$receipt"
node packages/mach-verify/src/cli.mjs --root . \
  --gates verification/verify/native-gates.json --expected-head "$head" \
  --artifact dist/quote-server --check-receipt "$receipt"
```

The file may predate the gates; checksums show the bytes observed, not which
command produced them or who ran it. Use trusted files, gate commands, receipt
storage and a quiescent worktree. This is not signed provenance, a filesystem
sandbox or an atomic snapshot across files and Git state.

## Spec and policy input snapshots

VERIFY-007: With `--expected-head`, repeat `--input <file>` to list inputs
such as a tracked spec and a local policy config. The runner captures these
SHA-256 checksums and sizes before starting gates and compares them again
before issuing a passing receipt. Changed or missing inputs prevent passing
evidence even when Git ignores the file and all commands report success.
Failed runs can report the initial snapshot for diagnosis, not a pass.

Pass the exact same input paths, in any order, to `--check-receipt`; it
checks their current bytes without rerunning any gates. Receipts without
input evidence still work without the flag. Inputs and artifacts use the same
path restrictions and limits independently; a path cannot be both in one
run. An input snapshot is neither continuous monitoring nor proof that a
particular command read a file. A change reverted between snapshots is not
detected. The receipt does not copy file contents or collect environment
variables. Do not select secrets; even a checksum can disclose a guessed
low-entropy value.

For example, add `--input specs/orders.md --input dist/local-policy.json` to
both revision-bound commands above once the local policy exists. A file is
not automatically discovered or passed to a gate just because it is selected.

## Tool version observations

VERIFY-008: With `--expected-head`, opt into `--tools <json>` for a trusted
version-1 configuration with 1–8 `tools`. Each entry has `id`, literal
`argv`, project-relative `cwd` and `timeoutMs` (at most five seconds). Each
probe must succeed and print one short printable ASCII version line with
a digit (up to 128 characters). Only the version line and ID are stored;
probe stderr and extra logs are not included. The probes run before gates
and, for passing evidence, again afterward. A failure, cancellation, or
changed version cannot support a passing receipt.

For example, add `--tools verification/verify/tool-versions.json` to both
revision-bound commands to record Node and Go versions. Validation reruns
the explicitly configured probes, not the gates, and compares the exact
normalized probe config and observed version lines. It does not execute
commands named only by a receipt. Receipts without probes still validate
without the flag and do not run any tool queries.

A probe runs a trusted local command with the caller's environment and
permissions, so use version-only commands and do not print secrets.
A version string is not proof that a gate used the same binary, and it
is neither a signed attestation nor a full environment inventory.

For optional local-only changed-scope feedback, see [VERIFY-009](verify-local-scope.md).


## TypeScript core and native I/O boundary

The Verify core uses typed gate/result states and explicit I/O ports for execution, Git observations, hashing and file evidence. JSON is validated before use. The existing Node CLI and .mjs module entrypoints delegate to the typed core. Native process cancellation, bounded stream capture and file descriptor safety remain in the Node adapters. See [LANG-007c](language-adapters.md#strict-typescript-migration-verify-slice). This refactor does not add new receipt trust guarantees or alter the wire format.


## Internal structure (F2a candidate)

Verify source is grouped into domain (manifest and result/evidence types), ports (process, receipt and scope I/O contracts), operations (gate scheduling, receipt, profiles, tools, artifacts and local scope), adapters/node (native execution), a pure public index and a configured wiring facade for the CLI. Spec consumes the public index, never a private Verify implementation. The old .mjs entrypoints preserve compatibility. No report, receipt or command semantics are changed by this reorganization. See [self-architecture](self-architecture.md).


## Independently resolved required plans (P3a)

VERIFY-010: The pure SDK resolves a version-1 required plan using a trusted
language registry, an explicitly selected language/preset/adapter version and
capability set, and independently reviewed recipes for that exact combination.
The checkout-local Create Node facade supplies the built-in recipes
(`requiredVerificationPlan(selection)` and
`checkRequiredVerificationPlan(expectedSelection, input)`). No worker
configuration, project filesystem, command execution or installation participates
in resolution. Missing/ambiguous recipes, unsupported combinations and incomplete
or reordered generated check coverage fail closed. Capability sets without an
exact reviewed recipe fail even if the adapter declares the capability.

The plan records resolved language, adapter and preset versions, canonical
capabilities and an ordered Verify v1 manifest. TypeScript backend requires
architecture, lint, tsc typecheck, Bun tests and Node tests; their gate IDs use
hyphens instead of script-name colons. Go backend requires native build and
test, matching the current generated Go workflow; the checkout-local Go
architecture check remains separate and is still required in the existing
repository CI. Every gate has literal argv, root cwd and a 120-second timeout.
The plan is deeply immutable. Checking serialized plans requires an independently
supplied expected selection and exact semantic equality with the re-derived plan
(object key order is insignificant; gate and argument order is significant).
Deletion, substitution, profile downgrade, identity changes and additional fields
are rejected. Consumers must use the returned trusted plan, not the input.

The embedded manifest is compatible with existing Verify v1 normalization;
existing explicit manifests, additive profiles and receipt formats are unchanged.
Required plans do not accept a profile override; all derived gates are mandatory.
P3b will wire resolution to execution and receipt evidence for generated projects.
P4 must protect the expected selection, recipe definitions, verifier, workflow,
script definitions and executable inputs independently of the worker. In particular
a fixed `bun run test` argv does not prove the candidate's package script is safe
or correct. No protected merge, independent attestation, sandbox or new public
CLI is claimed by P3a.


## Unified checkout execution (P3b1)

VERIFY-011: The root composition entrypoint `node scripts/mach.ts` (also
`bun run mach` from the Mạch checkout) dispatches Create and Doctor through
their configured public APIs. Finite native commands setup/build/fmt/lint/test
resolve typed native plans and run through the existing Verify runner. Unsupported
commands fail rather than inventing defaults. All execution/doctor commands
require an explicit root, language and preset; adapter version is optional and
resolved by the reviewed registry. Create retains the existing default language
and non-overwrite behavior.

Unified verify always derives VERIFY-010's full manifest using the explicit
selection. It never reads mach.gates.json or mach.config.json to select gates.
It rejects unknown/duplicate options including --gates, --profile and
--local-scope before executing. The existing report and exit semantics remain:
0 pass/ready, 1 required execution failed/not-ready, 2 invalid invocation or
infrastructure/receipt input error. SIGINT/SIGTERM cancel finite execution using
the existing runner; no new process executor is introduced.

```sh
node scripts/mach.ts create demo --preset backend --lang typescript
node scripts/mach.ts doctor --root demo --lang typescript --preset backend
node scripts/mach.ts setup --root demo --lang typescript --preset backend
node scripts/mach.ts verify --root demo --lang typescript --preset backend
```

For a clean Git worktree, --expected-head issues the existing revision-bound
receipt for the derived manifest; --check-receipt requires the same expected
head and independently chosen selection. This binds the effective manifest,
not an additional independent selection digest or signed provenance.
Other legacy receipt evidence options were initially available through the unchanged
Verify CLI; P3b2 integrates them below. The required plan is derived again on receipt
validation. Go generation has no new Node/Bun application dependency.

This is a checkout-level composition boundary: scripts/mach.ts imports only
public APIs and Node entrypoint I/O; core rules and native execution remain
under the existing self-architecture policy. The canonical tooling compiler
covers the script; the structural graph currently covers packages/languages,
not root scripts. No new cross-package exception, package export or dependency
is added. Keep the composition thin; review extending structural coverage
separately before public distribution.

Doctor is an explicit command, not a sandbox or an automatic execution
preflight. Native execution inherits the caller environment and PATH, and
project scripts can execute arbitrary code; run only trusted projects locally.
No isolation or protected merge claim. P3b2 covers long-running dev, Architect/Spec dispatch and remaining integration below;
P4 must protect the verification path independently.


## Unified checkout command lifecycle (P3b2)

VERIFY-012: `mach dev` resolves the same native command plan as P2a and
requires an explicit root, language and preset. Only a reviewed dev command
with null timeout is accepted (currently Go backend; TypeScript has no dev
server). Unlike finite gates, dev streams stdout/stderr directly, has no
verification deadline, and never emits a passing gate or receipt. The
checkout process boundary runs literal argv with shell disabled from an
existing directory, on Linux/macOS, with inherited environment and no stdin.
On SIGINT/SIGTERM it forwards the signal to the child process group and
escalates to SIGKILL after two seconds or when the direct child exits after
cancellation; exit 130/143 denotes cancellation. Normal child exit codes
are preserved. Detached descendants can escape the group; no sandbox or
interactive TTY support is claimed.

```sh
node scripts/mach.ts dev --root quote-api --lang go --preset backend
node scripts/mach.ts architect --lang go check --root quote-api --policy quote-api/mach.architect.json
node scripts/mach.ts architect --lang typescript check --root my-app/src --tsconfig my-app/tsconfig.json --format json
node scripts/mach.ts spec validate --spec specs/orders.requirements.json
```

Architect and Spec delegate to fixed checkout-local existing CLI paths using
the current Node executable, preserving arguments, output, and exit codes.
TypeScript Architect supports check/graph/baseline/explain; Go supports check
only with explicit root/policy. Spec supports existing validation and mapping
flags. User arguments cannot select another executable or CLI path. These are
explicit local diagnostics, not automatic extra required gates or permission
to waive required verification. Existing entrypoints and generated bytes are
unchanged.

Unified verify also accepts repeated --input/--artifact and a single --tools
with --expected-head, passing them to existing receipt issuance and validation.
The effective required manifest is still independently re-derived. Tool probe
configuration is caller-trusted executable metadata, not discovered from the
project; use only reviewed inputs. Legacy profiles and local scope remain
separate and cannot downgrade unified verify. Receipt semantics remain local,
not signed or independently protected. P4 must protect the selection, probes,
verifier, scripts and merge authorization.

The root script and process helper are covered by the canonical compiler;
the existing structural architecture graph still covers packages/languages
only. This is an explicit checkout composition boundary, not a new application
runtime. CI acceptance includes real generated Go HTTP dev and cancellation,
legacy/new CLI parity for Architect and Spec, evidence round-trip and failure
controls, and all existing gates. Linux CI only; macOS intended but not
verified here. No new package exports, dependencies or policy exceptions.

## Protected ownership (P4a)

See [VERIFY-013](protected-ownership.md) for the independent ownership and
revision-bound change authorization contract. This is separate from local
scope and gate selection; it grants no merge permission or gate exemption.

## Trusted candidate snapshot (P4b1)

See [VERIFY-014a](trusted-candidate-snapshot.md) for data-only committed
candidate staging before isolated execution. No gate or receipt semantics
change; no merge permission is granted.

## Isolated gate execution (P4b2)

See [VERIFY-014b](isolated-gate-execution.md) for the separately configured
Linux offline execution API. Existing local gates and receipts remain unchanged.

## Isolated generated project parity (P4b3)

See [VERIFY-014c](isolated-project-parity.md) for explicit offline backend
profiles and dependency/build prerequisites. Required plans remain unchanged.

## Trusted evidence (P4c)

See [VERIFY-015](trusted-evidence.md) for independently expected, signed
isolated verification evidence. Local receipt v1 remains unchanged.

## Independent merge eligibility (P4d1)

See [VERIFY-016a](merge-eligibility.md) for PR-bound expiring requests,
independent signed evidence and single-use durable eligibility. Provider
enforcement is a separate step; no merge permission is granted here.

## GitHub check publication (P4d2a)

See [VERIFY-016b](github-check-publication.md) for independent source-pinned
check publication. Live protected merge deployment remains P4d2b.

## GitHub check lifecycle (P4d2b1)

See [VERIFY-016c](github-check-lifecycle.md) for local serialization, immutable
claims and observed revocation. [VERIFY-016d](../docs/github-disposable-proof.md)
live deployment proof is pending. No production merge permission.

## Disposable merge controller (P4d2b2)

See [VERIFY-016d implementation](github-disposable-merge.md). Live proof remains
pending; no production activation or automatic unattended merge.
