import type { PathValidator, ProjectPlan, TemplateReader } from "../../../packages/preset-sdk/src/language-types.ts";

const source = "examples/go/backend";
const referenceModule = "example.com/mach/go-backend";
const paths = [
  "cmd/server/main.go",
  "go.mod",
  "internal/app/http.go",
  "internal/app/http_test.go",
  "internal/domain/quote.go",
  "internal/infrastructure/catalog.go",
  "mach.architect.json",
];

const gates = ["build", "test"].map((command) => ({
  id: `go-${command}`,
  argv: ["go", command, "-buildvcs=false", "./..."],
  cwd: ".",
  timeoutMs: 120000,
}));
const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

export function assets(_readTemplate: TemplateReader): string[] {
  return ["LICENSE", ...paths.map((file) => `${source}/${file}`)];
}

export function plan(name: string, preset: string, validatePaths: PathValidator, readTemplate: TemplateReader): ProjectPlan {
  const module = `example.com/${name}`;
  const presets = [{ id: "go-backend", version: "1.0.0" }];
  const entries = paths.map((file): [string, string] => [
    file,
    readTemplate(`${source}/${file}`).replaceAll(referenceModule, module),
  ]);
  entries.push(
    ["LICENSE", readTemplate("LICENSE")],
    [".gitignore", "/dist/\n/coverage.out\n/server\n/server.exe\n"],
    ["mach.gates.json", json({ version: 1, gates })],
    [
      ".github/workflows/verify.yml",
      [
        "name: Verify",
        "on: [push, pull_request]",
        "permissions:",
        "  contents: read",
        "jobs:",
        "  verify:",
        "    runs-on: ubuntu-latest",
        "    env:",
        "      GOTOOLCHAIN: local",
        '      GOWORK: "off"',
        '      GOPROXY: "off"',
        '      CGO_ENABLED: "0"',
        "    steps:",
        "      - uses: actions/checkout@v4",
        "      - uses: actions/setup-go@v6",
        "        with:",
        "          go-version-file: go.mod",
        "          cache: false",
        ...gates.map(({ argv }) => `      - run: ${argv.join(" ")}`),
        "",
      ].join("\n"),
    ],
    [
      "mach.config.json",
      json({
        schemaVersion: 1,
        name,
        language: "go",
        preset,
        presets,
        module,
        checks: gates.map(({ id }) => id),
      }),
    ],
    [
      "README.md",
      `# ${name}

Standalone Mạch Go backend. Use the Go version pinned in \`go.mod\`.
Go is the only toolchain needed to build, test, or run the service.

\`\`\`sh
go build -buildvcs=false ./...
go test -buildvcs=false ./...
go run -buildvcs=false ./cmd/server
# In another terminal: curl 'http://127.0.0.1:8080/quote?quantity=2'
\`\`\`

The generated GitHub Actions workflow runs the same native build and test.
The example module path is \`example.com/${name}\`; change it in \`go.mod\` and
in local imports if you publish under a different module path.

Optional from a checkout of Mạch, with Node and Go installed:

\`\`\`sh
node packages/mach-architect/src/go-cli.mjs --root /path/to/${name} --policy /path/to/${name}/mach.architect.json
node packages/mach-verify/src/cli.mjs --root /path/to/${name} --gates /path/to/${name}/mach.gates.json
\`\`\`

The architecture check is separate from the generated native CI workflow.
`,
    ],
  );
  validatePaths([...entries.map(([file]) => file), "mach.lock.json"]);
  return { files: new Map(entries), presets, lockFields: { language: "go" } };
}
