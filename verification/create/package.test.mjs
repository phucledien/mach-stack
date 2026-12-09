import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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

const build = fileURLToPath(
  new URL("../../packages/create-mach/build-package.mjs", import.meta.url),
);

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

  const pkg = join(root, "package-stage");
  run(root, "bun", [build, pkg]);
  const [{ filename }] = JSON.parse(
    run(pkg, "npm", [
      "pack",
      "--json",
      "--ignore-scripts",
      "--pack-destination",
      root,
    ]),
  );
  assert.match(filename, /^mach-stack-create-mach-.*\.tgz$/);
  rmSync(pkg, { recursive: true });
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
    join(root, filename),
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
