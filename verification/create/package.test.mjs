import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { planProject } from "../../packages/create-mach/src/generate.mjs";

const build = fileURLToPath(new URL("../../scripts/package-create.ts", import.meta.url));

test("packed CLI installs offline and emits the same backend outside the checkout", {
  timeout: 120000,
}, (t) => {
  const root = mkdtempSync(join(tmpdir(), "mach-packed-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const run = (cwd, program, args) => {
    const result = spawnSync(program, args, {
      cwd,
      encoding: "utf8",
      timeout: 45000,
      env: { ...process.env, npm_config_cache: join(root, "npm-cache") },
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout + "\n" + result.stderr);
    return result.stdout;
  };

  const distribution = join(root, "distribution");
  const evidence = JSON.parse(run(root, process.execPath, [build, distribution]));
  const filename = evidence.archive;
  assert.match(filename, /^mach-stack-create-mach-.*\.tgz$/);
  const tarball = join(distribution, filename);
  const bytes = readFileSync(tarball);
  assert.equal(evidence.bytes, bytes.length);
  assert.equal(evidence.sha256, createHash("sha256").update(bytes).digest("hex"));
  assert.match(evidence.revision, /^[a-f0-9]{40,64}$/);
  assert.deepEqual(evidence.files, ["LICENSE", "README.md", "cli.mjs", "package.json"]);
  assert.deepEqual(JSON.parse(readFileSync(join(distribution, "manifest.json"), "utf8")), evidence);
  assert.equal(readFileSync(join(distribution, "SHA256SUMS"), "utf8"), `${evidence.sha256}  ${filename}\n`);
  const duplicate = spawnSync(process.execPath, [build, distribution], { cwd: root, encoding: "utf8", timeout: 45000 });
  assert.equal(duplicate.status, 1, duplicate.stdout + duplicate.stderr);
  assert.deepEqual(readFileSync(tarball), bytes);
  const consumer = join(root, "consumer");
  mkdirSync(consumer);
  writeFileSync(
    join(consumer, "package.json"),
    '{"name":"consumer","private":true}\n',
  );
  run(consumer, "npm", [
    "install",
    "--offline",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    tarball,
  ]);
  for (const language of ["typescript", "go"]) {
    const name = `packaged-${language}`;
    run(consumer, join(consumer, "node_modules", ".bin", "create-mach"), [
      name,
      "--preset",
      "backend",
      ...(language === "go" ? ["--lang", "go"] : []),
    ]);
    for (const [path, content] of planProject(name, "backend", language)) {
      assert.equal(
        readFileSync(join(consumer, name, path), "utf8"),
        content,
        path,
      );
    }
  }
});
