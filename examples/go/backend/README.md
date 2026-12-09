# Mach Go backend proof

A standard-library HTTP quote service and a narrow proof that Mach's TypeScript
and Go dependency readers can share a declarative layer policy. This is a
checked-in reference used by the [Go backend generator](../../../specs/backend-generation.md#go-backend-generation-create-011).

## Develop with native Go

Use Go 1.27.4. No Node or Bun is needed to compile, test or run the service.

```sh
cd examples/go/backend
go build -buildvcs=false ./...
go test -buildvcs=false ./...
go run -buildvcs=false ./cmd/server
# From a second shell:
curl 'http://127.0.0.1:8080/quote?quantity=2'
# {"totalCents":2598}
```

## Verify architecture

From the Mạch repo root, with the same Go version on PATH and Node 22+:

```sh
bun install --frozen-lockfile
node packages/mach-architect/src/go-cli.mjs \
  --root examples/go/backend --policy examples/go/backend/mach.architect.json
node --test verification/go-proof/*.test.mjs
```

The dedicated CI job runs native build and test, then deliberately adds a
compiler-legal domain → infrastructure import to a scratch copy. Go still builds
it; Mach rejects it with `ARCH-001`, the same code as a TypeScript fixture under
the same policy. The committed example stays clean.

The adapter is experimental. It inspects production imports between packages in
one explicit module with CGO disabled, using the selected Go build context and
no workspace, toolchain auto-download or dependency fetching. Standard-library
and external-module edges are out of the layer matrix; missing package discovery
fails. It does not inspect test-only imports or all tags/platforms, report source
columns, check Go purity, apply debt baselines or claim language parity. The Go
service itself depends only on Go; Mach's check is a separate development/CI step.
