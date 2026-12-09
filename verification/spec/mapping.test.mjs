import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { validateMappings } from "../../packages/mach-spec/src/mapping.mjs";

const source = new URL("../../specs/orders.requirements.json", import.meta.url);
const cli = fileURLToPath(
  new URL("../../packages/mach-spec/src/cli.mjs", import.meta.url),
);
const fixture = (file) =>
  new URL(`fixtures/orders.${file}.json`, import.meta.url);
const json = (url) => JSON.parse(readFileSync(url, "utf8"));
const spec = json(source);
const mapping = json(fixture("mapping"));
const catalog = json(fixture("tests"));
const gates = json(fixture("gates"));
const baseArgs = [cli, "validate", "--spec", fileURLToPath(source)];
const opts = [
  "--mapping",
  "mapping",
  "--test-catalog",
  "tests",
  "--gates",
  "gates",
];
const fixtureArgs = opts.map((item, i) =>
  i % 2 ? fileURLToPath(fixture(item)) : item,
);
const run = (...extra) =>
  spawnSync(process.execPath, [...baseArgs, ...extra], { encoding: "utf8" });

test("real Orders links every entry in complete mode and retains plain validation", () => {
  const completed = run(...fixtureArgs, "--complete");
  assert.equal(completed.status, 0, completed.stderr);
  assert.deepEqual(JSON.parse(completed.stdout), {
    version: 1,
    status: "valid",
    specId: "orders",
    requirementCount: 4,
    invariantCount: 1,
    linkCount: 9,
  });
  const plain = run();
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(Object.hasOwn(JSON.parse(plain.stdout), "linkCount"), false);
  for (const item of catalog.tests) {
    const src = readFileSync(
      new URL(`../../${item.file}`, import.meta.url),
      "utf8",
    );
    if (item.id === "order-memory-cas") {
      assert.ok(src.includes("atomic CAS and outbox contract"));
      assert.ok(src.includes("contract('memory'"));
    } else {
      assert.ok(src.includes(item.title), item.id);
    }
  }
});

test("partial links validate only without complete; missing entries keep spec order", () => {
  const partial = {
    ...mapping,
    links: mapping.links.filter(
      ({ entryId }) => entryId !== "REQ-04" && entryId !== "REQ-01",
    ),
  };
  assert.equal(validateMappings(spec, partial, catalog, gates).status, "valid");
  assert.deepEqual(
    validateMappings(spec, partial, catalog, gates, {
      complete: true,
    }).diagnostics.map(({ code, path }) => [code, path]),
    [
      ["SPEC-006", "/spec/entries/0/id"],
      ["SPEC-006", "/spec/entries/3/id"],
    ],
  );
  const ambiguous = run("--complete");
  assert.equal(ambiguous.status, 2);
  assert.match(ambiguous.stderr, /--mapping, --test-catalog and --gates/);
});

test("rejects malformed, duplicated, unknown and inconsistent references", () => {
  const link = mapping.links[0];
  const results = [
    [
      validateMappings(spec, { ...mapping, version: 2 }, catalog, gates),
      "SPEC-003",
      "/mapping/version",
    ],
    [
      validateMappings(spec, { ...mapping, specId: "other" }, catalog, gates),
      "SPEC-004",
      "/mapping/specId",
    ],
    [
      validateMappings(
        spec,
        {
          ...mapping,
          links: [
            {
              ...link,
              entryId: "REQ-99",
              testId: "not-found",
              gateId: "fake-gate",
            },
          ],
        },
        catalog,
        gates,
      ),
      "SPEC-004",
      "/mapping/links/0/entryId",
    ],
    [
      validateMappings(
        spec,
        { ...mapping, links: [link, link] },
        catalog,
        gates,
      ),
      "SPEC-005",
      "/mapping/links/1",
    ],
    [
      validateMappings(
        spec,
        { ...mapping, links: [{ ...link, gateId: "orders-build" }] },
        catalog,
        gates,
      ),
      "SPEC-004",
      "/mapping/links/0/gateId",
    ],
    [
      validateMappings(
        spec,
        mapping,
        { ...catalog, tests: [catalog.tests[0], catalog.tests[0]] },
        gates,
      ),
      "SPEC-005",
      "/catalog/tests/1/id",
    ],
    [
      validateMappings(
        spec,
        mapping,
        { ...catalog, tests: [{ ...catalog.tests[0], gateId: "absent" }] },
        gates,
      ),
      "SPEC-004",
      "/catalog/tests/0/gateId",
    ],
    [
      validateMappings(spec, mapping, catalog, {
        ...gates,
        gates: [gates.gates[0], gates.gates[0]],
      }),
      "SPEC-003",
      "/gates",
    ],
  ];
  for (const [result, code, path] of results) {
    assert.equal(result.status, "invalid");
    assert.equal(result.diagnostics[0].code, code);
    assert.equal(result.diagnostics[0].path, path);
  }
  const unknown = results[2][0].diagnostics;
  assert.deepEqual(unknown.map(({ path }) => path).slice(1), [
    "/mapping/links/0/testId",
    "/mapping/links/0/gateId",
  ]);
});

test("validation never executes commands from the supplied Verify manifest", (t) => {
  const root = mkdtempSync(join(tmpdir(), "mach-mapping-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const manifest = join(root, "gates.json");
  const marker = join(root, "executed");
  writeFileSync(
    manifest,
    JSON.stringify({
      ...gates,
      gates: gates.gates.map((gate) => ({
        ...gate,
        argv: [
          process.execPath,
          "-e",
          "require('node:fs').writeFileSync(process.argv[1], '')",
          marker,
        ],
      })),
    }),
  );
  const result = run(...fixtureArgs.slice(0, -1), manifest, "--complete");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(marker), false);
});

test("P3b2: unified Spec preserves complete mapping validation and errors", () => {
  const mach = fileURLToPath(new URL("../../scripts/mach.ts",import.meta.url));
  const invoke = (...args) => spawnSync(process.execPath,[mach,"spec","validate","--spec",fileURLToPath(source),...args],{encoding:"utf8",timeout:30000});
  for(const args of [[],[...fixtureArgs,"--complete"],["--complete"]]){
    const legacy=run(...args), unified=invoke(...args);
    assert.equal(unified.status,legacy.status,unified.stderr);
    assert.equal(unified.stdout,legacy.stdout);
    assert.equal(unified.stderr,legacy.stderr);
  }
});
