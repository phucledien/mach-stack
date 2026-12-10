# Trusted fixture recipe. Build context contains only reviewed generated
# package.json, bun.lock and the exact CI Bun binary (not candidate code).
FROM node:22-bookworm-slim
COPY bun /usr/local/bin/bun
RUN test "$(bun --version)" = "1.4.5" && node -e 'if (process.versions.node.split(".")[0] !== "22") process.exit(1)'
WORKDIR /opt/mach-deps
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --ignore-scripts && chmod -R a+rX /opt/mach-deps
