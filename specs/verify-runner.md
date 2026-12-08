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

VERIFY-002: Run every gate in manifest order and return a version-1 JSON report.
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

Use the pinned [Go example toolchain](../examples/go-backend/README.md), Bun and
Node from the main README. This adds a proof gate in CI without replacing
existing checks. Run only manifests and executables you trust; commands inherit
the invoking process environment and OS permissions and may write files. Keep
the required gate config under review. This report describes an invocation,
not revision-bound or signed evidence. Profiles, user cancellation, artifact
hashes, provenance, and evidence validation remain later slices.
