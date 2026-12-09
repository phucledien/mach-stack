import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, lstatSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "@typescript/typescript6";
import inventory from "../../policies/self/compatibility-v1.json" with { type: "json" };

const root = fileURLToPath(new URL("../../", import.meta.url));
const tracked = () => [...new Set(execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean))].sort();
const relative = (file) => path.relative(root, file).split(path.sep).join("/");
const isTest = (file) => /^verification\/.+\.test\.mjs$/.test(file) ||
  /^examples\/typescript\/ecommerce\/(?:src\/.+\/verification|verification\/acceptance)\/[^/]+\.test\.mjs$/.test(file);
const isApplication = (file) => /^examples\/typescript\/[^/]+\/src\/.+\.ts$/.test(file);

test("all repository JavaScript has a reviewed compatibility, bootstrap or test role", () => {
  assert.equal(inventory.version, 1);
  const sources = tracked();
  const approved = new Set([...Object.keys(inventory.wrappers), ...Object.keys(inventory.bootstrap), ...inventory.fixtures]);
  for (const file of sources) {
    if (/\.(?:js|mjs|cjs|jsx)$/.test(file)) assert.ok(approved.has(file) || isTest(file), `Unreviewed JavaScript: ${file}`);
  }
  for (const file of approved) assert.ok(sources.includes(file) && lstatSync(path.join(root, file)).isFile(), `Missing reviewed file: ${file}`);
  for (const [file, rule] of Object.entries(inventory.wrappers)) {
    const content = readFileSync(path.join(root, file), "utf8").replace(/^\/\/[^\n]*\n/gm, "").trim();
    const expected = rule.exports === null
      ? `import "${rule.target}";`
      : `export { ${rule.exports.join(", ")} } from "${rule.target}";`;
    assert.equal(content, expected, `Compatibility API changed: ${file}`);
    const target = relative(path.resolve(root, path.dirname(file), rule.target));
    assert.ok(sources.includes(target), `Missing wrapper target: ${target}`);
  }
});

test("canonical compiler config covers every non-application TypeScript file", () => {
  const config = path.join(root, "tsconfig.tooling.json");
  const loaded = ts.readConfigFile(config, ts.sys.readFile);
  assert.equal(loaded.error, undefined);
  const parsed = ts.parseJsonConfigFileContent(loaded.config, ts.sys, root, {}, config);
  assert.deepEqual(parsed.errors, []);
  const compiled = new Set(parsed.fileNames.map(relative));
  for (const file of tracked()) {
    if (/\.(?:ts|tsx|cts|mts)$/.test(file) && !isApplication(file))
      assert.ok(compiled.has(file), `TypeScript source omitted by tooling config: ${file}`);
  }
  for (const option of ["strict", "noUncheckedIndexedAccess", "exactOptionalPropertyTypes", "noImplicitReturns", "noUnusedLocals", "noUnusedParameters", "noEmit"])
    assert.equal(parsed.options[option], true, option);
  assert.equal(parsed.options.allowJs ?? false, false);
});
