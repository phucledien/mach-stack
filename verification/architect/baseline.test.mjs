import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(
  new URL("../../packages/mach-architect/src/cli.mjs", import.meta.url),
);
const screenImport = "import '../screens/index.js';";
const policy = {
  version: 1,
  layers: [
    { name: "ui", roots: ["screens"] },
    { name: "core", roots: ["model", "logic"], pure: true },
  ],
  allow: [
    { from: "ui", to: "core" },
    { from: "core", to: "core" },
  ],
};

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "mach-debt-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function put(file, content) {
    const target = join(root, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(
      target,
      typeof content === "string" ? content : JSON.stringify(content),
    );
  }
  function command(...args) {
    const r = spawnSync(process.execPath, [cli, ...args], {
      cwd: root,
      encoding: "utf8",
    });
    assert.ifError(r.error);
    return r;
  }
  const scan = (mode, ...args) =>
    command(mode, "--root", "src", "--policy", "policy.json", ...args);
  put("policy.json", policy);
  put("src/screens/index.ts", "export {};");
  put("src/logic/legacy.ts", screenImport);
  return {
    root,
    put,
    scan,
    command,
    preview: () => scan("baseline"),
    approve: (value) => put("approved.json", value),
    run: () => scan("check", "--baseline", "approved.json", "--format", "json"),
  };
}

test("read-only preview binds reviewed occurrences to policy and rejects changes to debt", (t) => {
  const { root, preview, approve, run, scan, put } = fixture(t);
  const before = readdirSync(root, { recursive: true }).sort();
  const debt = preview();
  assert.equal(debt.status, 0, debt.stderr);
  assert.equal(preview().stdout, debt.stdout);
  assert.deepEqual(readdirSync(root, { recursive: true }).sort(), before);
  const baseline = JSON.parse(debt.stdout);
  assert.equal(baseline.version, 1);
  assert.match(baseline.policyFingerprint, /^[0-9a-f]{64}$/);
  assert.deepEqual(baseline.entries, [
    {
      from: "logic/legacy.ts",
      to: "screens/index.ts",
      specifier: "../screens/index.js",
      count: 1,
    },
  ]);
  approve(baseline);
  assert.equal(
    scan("check").status,
    1,
    "baseline must not be implicitly loaded",
  );
  const good = run();
  assert.equal(good.status, 0, good.stderr);
  assert.equal(JSON.parse(good.stdout).baselined.length, 1);

  put("src/logic/legacy.ts", "\n\n" + screenImport);
  put("policy.json", {
    ...policy,
    layers: [
      { ...policy.layers[1], roots: ["logic", "model"] },
      policy.layers[0],
    ],
    allow: [...policy.allow].reverse(),
  });
  assert.equal(run().status, 0);
  assert.equal(
    preview().stdout,
    debt.stdout,
    "line and policy order are irrelevant",
  );

  put("src/logic/another.ts", screenImport);
  let bad = run();
  assert.equal(bad.status, 1, bad.stderr);
  assert.deepEqual(
    JSON.parse(bad.stdout).diagnostics.map((d) => [d.code, d.file]),
    [["ARCH-001", "logic/another.ts"]],
  );
  put("src/logic/another.ts", "export {};");
  put("src/logic/legacy.ts", screenImport + "\n" + screenImport);
  bad = run();
  assert.equal(bad.status, 1);
  assert.deepEqual(
    JSON.parse(bad.stdout).diagnostics.map((d) => [d.code, d.line]),
    [["ARCH-001", 2]],
  );
  assert.equal(JSON.parse(preview().stdout).entries[0].count, 2);

  put("src/logic/legacy.ts", "export {};");
  const stale = run();
  assert.equal(stale.status, 1);
  assert.deepEqual(
    JSON.parse(stale.stdout).diagnostics.map((d) => d.code),
    ["ARCH-008"],
  );
  assert.equal(JSON.parse(preview().stdout).entries.length, 0);
});

test("baseline cannot mask other findings or travel to a changed policy", (t) => {
  const { preview, approve, run, scan, command, put } = fixture(t);
  const baseline = JSON.parse(preview().stdout);
  approve(baseline);
  put("src/screens/index.ts", "import '../logic/legacy.js';");
  put("src/model/impure.ts", "Date.now();");
  put("src/model/missing.ts", "import './not-found.js';");
  put("src/loose.ts", "export {};");
  const bad = run();
  assert.equal(bad.status, 1);
  assert.deepEqual(
    JSON.parse(bad.stdout)
      .diagnostics.map((d) => d.code)
      .sort(),
    ["ARCH-003", "ARCH-005", "ARCH-006", "ARCH-007"],
  );
  const unreviewable = preview();
  assert.equal(unreviewable.status, 1);
  assert.match(unreviewable.stderr, /cycle/);
  assert.equal(JSON.parse(unreviewable.stdout).entries.length, 1);
  assert.equal(scan("graph", "--baseline", "approved.json").status, 2);
  assert.equal(command("baseline", "--root", "src").status, 2);

  put("policy.json", { ...policy, allow: [] });
  const changed = run();
  assert.equal(changed.status, 2);
  assert.match(changed.stderr, /fingerprint differs/);
  assert.equal(changed.stdout, "");
});

test("invalid, duplicate and impossible baseline entries fail closed", (t) => {
  const { preview, approve, run } = fixture(t);
  const b = JSON.parse(preview().stdout);
  const [entry] = b.entries;
  for (const invalid of [
    "{",
    { ...b, version: 2 },
    { ...b, entries: [{ ...entry, count: -1 }] },
    { ...b, entries: [{ ...entry, count: Number.MAX_SAFE_INTEGER + 1 }] },
    { ...b, entries: [{ ...entry, from: "../legacy.ts" }] },
    { ...b, entries: [{ ...entry, code: "ARCH-005" }] },
    { ...b, entries: [entry, entry] },
  ]) {
    approve(invalid);
    const result = run();
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /Invalid architecture baseline/);
  }
});
