import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { cases } from "./cases.mjs";

const checker = fileURLToPath(new URL("../../examples/typescript/ecommerce/scripts/check-architecture.mjs", import.meta.url));
for (const fixture of cases) {
  test(fixture.name, () => {
    const root = mkdtempSync(join(tmpdir(), "mach-architecture-"));
    try {
      for (const [relative, source] of Object.entries(fixture.files)) {
        const target = join(root, relative);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, source);
      }
      const result = spawnSync("bun", [checker, "--root", root], {
        encoding: "utf8", timeout: 15000
      });
      assert.ifError(result.error);
      assert.equal(result.signal, null);
      if (fixture.diagnostic) {
        assert.equal(result.status, 1, result.stdout + result.stderr);
        assert.ok(result.stderr.includes(fixture.diagnostic), result.stderr);
      } else {
        assert.equal(result.status, 0, result.stdout + result.stderr);
        assert.match(result.stdout, /no forbidden edges or cycles/);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
