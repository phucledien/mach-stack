import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { planProject } from "../../packages/create-mach/src/generate.mjs";

const cli = fileURLToPath(
  new URL("../../packages/create-mach/src/cli.mjs", import.meta.url),
);
const run = (cwd, name, ...flags) =>
  spawnSync(process.execPath, [cli, name, "--preset", "backend", ...flags], {
    cwd,
    encoding: "utf8",
  });

test("explicit TypeScript is identical to the legacy default", () => {
  assert.deepEqual(
    planProject("quote-api", "backend", "typescript"),
    planProject("quote-api", "backend"),
  );
});

test("Go is deterministic with module-local imports, native gates and matching CI", (t) => {
  const one = mkdtempSync(join(tmpdir(), "mach-go-one-"));
  const two = mkdtempSync(join(tmpdir(), "mach-go-two-"));
  t.after(() => {
    rmSync(one, { recursive: true, force: true });
    rmSync(two, { recursive: true, force: true });
  });
  const unsupported = run(one, "quote-api", "--lang", "rust");
  assert.match(unsupported.stderr, /Unsupported language/);
  assert.deepEqual(readdirSync(one), []);
  for (const root of [one, two]) {
    const result = run(root, "quote-api", "--lang", "go");
    assert.equal(result.status, 0, result.stderr);
  }
  const files = planProject("quote-api", "backend", "go");
  assert.equal(files.has("package.json"), false);
  assert.equal(files.has("bun.lock"), false);
  assert.match(files.get("go.mod"), /^module example\.com\/quote-api\n/);
  assert.match(
    files.get("cmd/server/main.go"),
    /example\.com\/quote-api\/internal\/app/,
  );
  for (const [file, content] of files) {
    assert.equal(readFileSync(join(one, "quote-api", file), "utf8"), content);
    assert.equal(readFileSync(join(two, "quote-api", file), "utf8"), content);
  }
  const lock = JSON.parse(files.get("mach.lock.json"));
  assert.equal(lock.language, "go");
  assert.deepEqual(
    lock.artifacts.map(({ path }) => path),
    [...files.keys()].filter((x) => x !== "mach.lock.json"),
  );
  for (const { path, sha256 } of lock.artifacts) {
    assert.equal(
      sha256,
      createHash("sha256").update(files.get(path)).digest("hex"),
    );
  }
  const config = JSON.parse(files.get("mach.config.json"));
  const { gates } = JSON.parse(files.get("mach.gates.json"));
  assert.deepEqual(
    config.checks,
    gates.map(({ id }) => id),
  );
  assert.deepEqual(
    gates.map(({ argv }) => argv),
    [
      ["go", "build", "-buildvcs=false", "./..."],
      ["go", "test", "-buildvcs=false", "./..."],
    ],
  );
  for (const { argv } of gates)
    assert.ok(
      files
        .get(".github/workflows/verify.yml")
        .includes(`run: ${argv.join(" ")}`),
    );
  assert.equal(run(one, "quote-api", "--lang", "go").status, 1);
});
