import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkArchitecture } from "../../packages/mach-architect/src/check.mjs";

const cli = fileURLToPath(
  new URL("../../packages/mach-architect/src/cli.mjs", import.meta.url),
);
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "mach-layer-policy-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const put = (file, content) => {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  };
  return {
    root,
    put,
    src: join(root, "src"),
    policy: join(root, "config", "architecture.json"),
  };
}

const config = {
  version: 1,
  layers: [
    { name: "presentation", roots: ["screens"] },
    { name: "business", roots: ["rules", "models"], pure: true },
  ],
  allow: [
    { from: "presentation", to: "business" },
    { from: "business", to: "business" },
  ],
};

test("existing project opts into a strict directed layer matrix with aliases", (t) => {
  const { root, put, src, policy } = fixture(t);
  put("config/architecture.json", JSON.stringify(config));
  put(
    "tsconfig.json",
    JSON.stringify({
      compilerOptions: { module: "NodeNext", paths: { "@/*": ["./src/*"] } },
      include: ["src/**/*.ts"],
    }),
  );
  put("src/models/item.ts", "export type Item = string;");
  put("src/rules/item.ts", "export type { Item } from '@/models/item';");
  put("src/screens/main.ts", "export type { Item } from '@/rules/item';");
  const run = (command, ...extra) =>
    spawnSync(
      process.execPath,
      [
        cli,
        command,
        "--root",
        "src",
        "--tsconfig",
        "tsconfig.json",
        "--format",
        "json",
        ...extra,
      ],
      { cwd: root, encoding: "utf8" },
    );
  assert.equal(
    run("check").status,
    1,
    "the starter policy must remain the default even if a policy file exists",
  );
  const good = run("check", "--policy", policy);
  assert.equal(good.status, 0, good.stderr);
  assert.deepEqual(JSON.parse(good.stdout).diagnostics, []);

  put("src/rules/reversed.ts", "\nexport type { Item } from '@/screens/main';");
  put("src/screens-extra/lonely.ts", "export {};");
  const bad = run("check", "--policy", policy);
  assert.equal(bad.status, 1, bad.stderr);
  assert.equal(run("check", "--policy", policy).stdout, bad.stdout);
  const parsed = JSON.parse(bad.stdout);
  assert.deepEqual(parsed.diagnostics, [
    {
      code: "ARCH-001",
      message:
        "rules/reversed.ts -> screens/main.ts: forbidden dependency (business -> presentation)",
      file: "rules/reversed.ts",
      line: 2,
      column: 1,
    },
    {
      code: "ARCH-007",
      message: "screens-extra/lonely.ts: no configured layer",
      file: "screens-extra/lonely.ts",
      line: null,
      column: null,
    },
  ]);
  const graph = run("graph", "--policy", policy);
  assert.equal(graph.status, 1);
  assert.match(graph.stderr, /forbidden dependency/);
  assert.deepEqual(JSON.parse(graph.stdout), {
    files: parsed.files,
    edges: parsed.edges,
  });
  assert.equal(
    checkArchitecture(src, { policy, tsconfig: join(root, "tsconfig.json") })
      .diagnostics.length,
    2,
  );

  put("config/architecture.json", "{");
  const invalid = run("check", "--policy", policy);
  assert.equal(invalid.status, 2);
  assert.equal(invalid.stdout, "");
  assert.match(invalid.stderr, /Invalid architecture policy/);
});

test("custom policy preserves conservative imports, cycles and impurity checks", (t) => {
  const { put, src, policy } = fixture(t);
  put(
    "config/architecture.json",
    JSON.stringify({
      ...config,
      layers: [
        ...config.layers,
        { name: "other", roots: ["kernel"], pure: false },
      ],
      allow: [...config.allow, { from: "other", to: "business" }],
    }),
  );
  put("src/rules/a.ts", "import '../models/b.js';\nfetch('local');");
  put("src/models/b.ts", "import '../rules/a.js';");
  put("src/kernel/clock.ts", "Date.now();");
  put("src/screens/dynamic.ts", "const name = './main'; import(name);");
  const { diagnostics } = checkArchitecture(src, { policy });
  assert.ok(diagnostics.some((d) => d.code === "ARCH-006"));
  assert.ok(diagnostics.some((d) => d.code === "ARCH-004"));
  assert.deepEqual(
    diagnostics.filter((d) => d.code === "ARCH-005").map((d) => d.file),
    ["kernel/clock.ts", "rules/a.ts"],
  );

  put("config/architecture.json", JSON.stringify({ ...config, allow: [] }));
  const denied = checkArchitecture(src, { policy });
  assert.ok(
    denied.errors.some((message) => message.includes("(business -> business)")),
  );
});

test("invalid policies reject unknown fields, unsafe prefixes and ambiguous rules", (t) => {
  const { put, src, policy } = fixture(t);
  put("src/screens/main.ts", "export {};");
  for (const [value, error] of [
    [{ ...config, version: 2 }, /version 1/],
    [{ ...config, extra: true }, /unknown field/],
    [{ ...config, layers: [] }, /non-empty array/],
    [
      { ...config, layers: [{ name: "bad", roots: ["../src"] }] },
      /relative directory/,
    ],
    [
      { ...config, layers: [{ name: "bad", roots: ["ui/*"] }] },
      /relative directory/,
    ],
    [
      { ...config, layers: [{ name: "bad", roots: ["/src"] }] },
      /relative directory/,
    ],
    [
      { ...config, layers: [{ name: "bad", roots: ["ui", "UI"] }] },
      /case-colliding/,
    ],
    [
      { ...config, layers: [{ name: "bad", roots: ["ui", "ui/nested"] }] },
      /overlapping/,
    ],
    [
      { ...config, layers: [config.layers[0], config.layers[0]] },
      /duplicate layer/,
    ],
    [
      { ...config, layers: [{ ...config.layers[0], pure: "no" }] },
      /pure must be boolean/,
    ],
    [
      { ...config, allow: [{ from: "business", to: "undeclared" }] },
      /declared layers/,
    ],
    [
      { ...config, allow: [config.allow[0], config.allow[0]] },
      /duplicate allowed edge/,
    ],
  ]) {
    put("config/architecture.json", JSON.stringify(value));
    assert.throws(() => checkArchitecture(src, { policy }), error);
  }
});
