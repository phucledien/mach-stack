import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { formatGraph } from "../../packages/mach-architect/src/graph.mjs";

const cli = fileURLToPath(
  new URL("../../packages/mach-architect/src/cli.mjs", import.meta.url),
);
const run = (...args) =>
  spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });

test("graph exports all scanned files and resolved edges in deterministic order", (t) => {
  const root = mkdtempSync(join(tmpdir(), "mach-graph-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function add(file, content) {
    const dest = join(root, file);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, content);
  }

  add("src/modules/notes/index.ts", "export type Note = string;");
  add("src/kernel/solo.ts", "export {};");
  add("src/app/main.ts", "export type { Note } from '@/modules/notes/index';");
  add(
    "tsconfig.json",
    JSON.stringify({
      compilerOptions: { module: "NodeNext", paths: { "@/*": ["./src/*"] } },
      include: ["src/**/*.ts"],
    }),
  );
  const graph = (...args) =>
    run(
      "graph",
      "--root",
      join(root, "src"),
      "--tsconfig",
      join(root, "tsconfig.json"),
      ...args,
    );

  const json = graph();
  assert.equal(json.status, 0, json.stderr);
  assert.deepEqual(JSON.parse(json.stdout), {
    files: ["app/main.ts", "kernel/solo.ts", "modules/notes/index.ts"],
    edges: [{ from: "app/main.ts", to: "modules/notes/index.ts" }],
  });
  const mermaid = graph("--format", "mermaid");
  assert.equal(mermaid.status, 0, mermaid.stderr);
  assert.equal(
    mermaid.stdout,
    [
      "flowchart LR",
      '  n0["app/main.ts"]',
      '  n1["kernel/solo.ts"]',
      '  n2["modules/notes/index.ts"]',
      "  n0 --> n2",
      "",
    ].join("\n"),
  );
  assert.equal(graph("--format", "mermaid").stdout, mermaid.stdout);
  const dot = graph("--format", "dot");
  assert.equal(dot.status, 0, dot.stderr);
  assert.equal(
    dot.stdout,
    [
      "digraph Mach {",
      "  rankdir=LR;",
      '  n0 [label="app/main.ts"];',
      '  n1 [label="kernel/solo.ts"];',
      '  n2 [label="modules/notes/index.ts"];',
      "  n0 -> n2;",
      "}",
      "",
    ].join("\n"),
  );

  add(
    "src/kernel/solo.ts",
    "export type { Note } from '@/modules/notes/index';",
  );
  const invalid = graph("--format", "dot");
  assert.equal(invalid.status, 1);
  assert.match(invalid.stdout, /n1 -> n2;/);
  assert.match(invalid.stderr, /forbidden dependency/);
  assert.equal(graph("--format", "text").status, 2);
});

test("renderers treat graph syntax, control bytes and markup in filenames as data", () => {
  const files = ["z/last.ts", 'a/"]\nclick n0 "<i>%Đ\\N.ts'];
  const edges = [{ from: files[1], to: files[0] }];
  assert.equal(
    formatGraph({ files, edges }, "mermaid"),
    [
      "flowchart LR",
      '  n0["a/%22%5D%0Aclick n0 %22%3Ci%3E%25%C4%90%5CN.ts"]',
      '  n1["z/last.ts"]',
      "  n0 --> n1",
    ].join("\n"),
  );
  const dot = formatGraph({ files, edges }, "dot");
  assert.equal(dot.split("\n").length, 6);
  assert.ok(dot.includes(JSON.stringify('a/"]\\u{a}click n0 "<i>%Đ\\N.ts')));
  assert.match(dot, /n0 -> n1;/);
});

test("each built-in diagnostic has standalone remediation and unknown IDs fail closed", () => {
  for (let i = 0; i <= 8; i++) {
    const code = "ARCH-00" + i;
    const result = run("explain", code, "--format", "json");
    assert.equal(result.status, 0, result.stderr);
    const entry = JSON.parse(result.stdout);
    assert.equal(entry.code, code);
    assert.match(entry.policy, /\.md#/);
    assert.ok(entry.hint.length > 20);
  }
  assert.match(run("explain", "ARCH-001").stdout, /Remediation:/);
  for (const args of [["ARCH-999"], ["ARCH-001", "--root", "."], []]) {
    const bad = run("explain", ...args);
    assert.equal(bad.status, 2);
    assert.equal(bad.stdout, "");
  }
});

test("P3b2: unified TypeScript Architect preserves the legacy CLI output and exit codes", () => {
  const mach = fileURLToPath(new URL("../../scripts/mach.ts",import.meta.url));
  const invoke = (...args) => spawnSync(process.execPath,[mach,"architect","--lang","typescript",...args],{encoding:"utf8",timeout:30000});
  for(const args of [["explain","ARCH-001","--format","json"],["explain","ARCH-999"],["graph","--root","/definitely-missing-mach-root"]]){
    const original=run(...args), unified=invoke(...args);
    assert.equal(unified.status,original.status,unified.stderr);
    assert.equal(unified.stdout,original.stdout);
    assert.equal(unified.stderr,original.stderr);
  }
  assert.equal(spawnSync(process.execPath,[mach,"architect","--lang","go","graph"],{encoding:"utf8"}).status,2);
});
