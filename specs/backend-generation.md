# Built-in backend generation

Status: candidate local CLI, not a published package.

- CREATE-005: Generate the built-in backend preset into a new directory named by a lowercase kebab-case project name. No interaction, dependency install, remote fetch, or executable templates during generation.
- CREATE-006: Resolve pinned built-in preset versions; emit a stable path-sorted project and SHA-256 content records in mach.lock.json. The lock does not hash itself. Identical name, preset and checkout produce identical bytes. File timestamps and permissions are not part of the hash.
- CREATE-007: Reject nonportable paths, relative escapes, duplicate or case-colliding files/directories, and existing output roots. Reject symlink components in templates and do not reuse pre-existing output subdirectories. Writes are exclusive; an interrupted write can leave a new partial directory. The destination parent and checkout are trusted and must not be concurrently mutated by another process.
- CREATE-008: A generated backend outside this monorepo installs from its own frozen lockfile, passes compiler parity and the architecture/lint/Bun and Node tests, and runs the reference demo.

The backend is derived from the checked-in ecommerce example and a pinned, standalone Bun lockfile. Update the template file allowlist and standalone lock seed intentionally when the example or tooling changes. Do not read a remote catalog or execute anything from a preset.

Run the test from the repository with `bun run test:create`. For manual use from a writable directory outside the checkout:

```sh
node --experimental-strip-types /absolute/path/to/mach-stack/packages/create-mach/src/cli.mjs my-backend --preset backend
cd my-backend
bun install --frozen-lockfile
bun run verify
bun run demo
```

Not included: publishing, arbitrary templates, general-purpose capability policy and remote catalogs, interactive CLI, or module generation.

## Built-in composition (CREATE-009)

The built-in preset files are checked against the versioned schema in
`packages/preset-sdk/schema/manifest-v1.json`, then the exact resolver checks
identity, dependency ordering, version conflicts and declaration conflicts.
A valid project selects exactly one base and one application. Contributions
add files and required verification commands; they cannot replace an existing
file or remove a required command. Conflicting filenames fail even if they
differ only by case. Runtime template reading is limited to the built-in
repository and example sources. Catalogs, roots, and artifact counts are
bounded. These interfaces do not load external configurations.

## Local package candidate (CREATE-010)

Build `bun run build:create /tmp/mach-create-package` into a new directory.
From that directory, `npm pack --ignore-scripts` creates a local tarball.
Install that tarball into a disposable Node project, then invoke
`node_modules/.bin/create-mach my-backend --preset backend`.

The package embeds only the versioned built-in assets and the validator at
build time. It does not read live templates from the source checkout after
install. CI checks offline installation of the packed CLI and byte parity
between packed and source entrypoints. Registry publication is not part of
this step.

## Go backend generation (CREATE-011)

`--lang go` selects the Go backend planner; leaving the flag out or passing
`--lang typescript` uses the original byte-compatible TypeScript planner.
Both use the same safe file writer, deterministic locks, and offline package
asset pipeline. The TypeScript preset composition schema is unchanged. Go's
built-in planner uses a reviewed file list and the native Go layout
(`cmd/`, `internal/`); it does not use Bun scripts or TypeScript templates.

```sh
node /absolute/path/to/mach-stack/packages/create-mach/src/cli.mjs quote-api --preset backend --lang go
cd quote-api
go build -buildvcs=false ./...
go test -buildvcs=false ./...
go run -buildvcs=false ./cmd/server
```

Install the repository's dependencies before using its source CLI. Node is
used to run the generator, not to build, test, run or deploy its Go output.
The generated `go.mod` pins the toolchain and uses `example.com/<name>` as
the example module path. Generated imports match it. The generated GitHub
Actions workflow runs the same native build/test commands, which are also
declared in `mach.gates.json` for optional Mach Verify use. Mach Architect
uses the generated `mach.architect.json` with a separate checkout-local
command shown in the generated README; it is not part of the Go-only CI
workflow. No Go/TS mixed-project manifest, arbitrary plugin or registry release
is introduced by this step.
