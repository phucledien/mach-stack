.PHONY: bootstrap build test architecture verify demo typecheck lint format
bootstrap:
	bun install
build:
	bun run build
test:
	bun run test
architecture:
	bun run architecture
typecheck:
	bun run typecheck
lint:
	bun run lint
format:
	bun run format
verify:
	bun run verify
demo:
	bun run demo
