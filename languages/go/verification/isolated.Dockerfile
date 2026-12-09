# Standard-library backend fixture; no JS runtime or external Go modules.
FROM golang:1.27.4-bookworm
RUN test "$(go env GOVERSION)" = "go1.27.4"
