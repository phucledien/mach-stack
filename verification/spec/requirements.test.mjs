import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { validateRequirementDocument } from "../../packages/mach-spec/src/validate.mjs";

const cli = fileURLToPath(
  new URL("../../packages/mach-spec/src/cli.mjs", import.meta.url),
);
const json = new URL("../../specs/orders.requirements.json", import.meta.url);
const source = new URL("../../specs/orders.md", import.meta.url);
const orders = JSON.parse(readFileSync(json, "utf8"));
const run = (...args) =>
  spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });

test("Orders preserves every source ID and statement; the local CLI accepts it", () => {
  const rows = Array.from(
    readFileSync(source, "utf8").matchAll(
      /^\| ((?:REQ|INV)-[A-Z0-9-]+) \| ([^|]+?) \|/gm,
    ),
    ([, id, statement]) => ({ id, statement }),
  );
  assert.deepEqual(orders.entries, rows);
  const r = run("validate", "--spec", fileURLToPath(json));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), {
    version: 1,
    status: "valid",
    specId: "orders",
    requirementCount: 4,
    invariantCount: 1,
  });
});

test("IDs support both compact existing and namespaced forms", () => {
  const document = {
    version: 1,
    id: "another-orders",
    entries: [
      { id: "REQ-ORDER-001", statement: "Keep precise totals." },
      { id: "INV-02", statement: "Preserve the order ID." },
    ],
  };
  assert.equal(validateRequirementDocument(document).status, "valid");
});

test("version, unknown fields, malformed IDs/statements and bounds fail deterministically", () => {
  const schemaCases = [
    { ...orders, version: 2 },
    { ...orders, approved: true },
    { ...orders, id: "orders\n" },
    { ...orders, entries: [] },
    { ...orders, entries: Array(129).fill(orders.entries[0]) },
    ...["REQ-order-001", "REQ-HELLO", "REQ-001\n", "INV--01", "ORD-01"].map(
      (id) => ({
        ...orders,
        entries: [{ id, statement: "Definition." }],
      }),
    ),
    { ...orders, entries: [{ id: "REQ-01", statement: "  \t\n" }] },
    { ...orders, entries: [{ id: "REQ-01", statement: "x".repeat(2049) }] },
    { ...orders, entries: [{ id: "REQ-01", statement: "x", gate: "build" }] },
  ];
  for (const candidate of schemaCases) {
    const first = validateRequirementDocument(candidate);
    assert.equal(first.status, "invalid");
    assert.equal(first.diagnostics[0].code, "SPEC-001");
    assert.deepEqual(validateRequirementDocument(candidate), first);
  }
});

test("duplicate IDs with different statements fail in document order", (t) => {
  const root = mkdtempSync(join(tmpdir(), "mach-spec-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "spec.json");
  writeFileSync(
    file,
    JSON.stringify({
      ...orders,
      entries: [
        ...orders.entries,
        { id: "REQ-01", statement: "Different." },
        orders.entries[4],
      ],
    }),
  );
  const result = run("validate", "--spec", file);
  assert.equal(result.status, 1);
  assert.deepEqual(
    JSON.parse(result.stdout).diagnostics.map(({ code, path }) => [code, path]),
    [
      ["SPEC-002", "/entries/5/id"],
      ["SPEC-002", "/entries/6/id"],
    ],
  );
});

test("CLI rejects malformed UTF-8/JSON, oversize files and ambiguous usage", (t) => {
  const root = mkdtempSync(join(tmpdir(), "mach-spec-input-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "spec.json");
  const check = (pattern, ...args) => {
    const r = run("validate", "--spec", file, ...args);
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, pattern);
    assert.equal(r.stdout, "");
  };
  writeFileSync(file, Buffer.from([0x22, 0xff, 0x22]));
  check(/valid UTF-8 JSON/);
  writeFileSync(file, "{malformed}");
  check(/valid UTF-8 JSON/);
  truncateSync(file, 256 * 1024 + 1);
  check(/exceeds 256 KiB/);
  check(/exactly one --spec/, "--spec", file);
  assert.match(run("validate").stderr, /exactly one --spec/);
});
