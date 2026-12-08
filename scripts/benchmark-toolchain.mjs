import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir, cpus, platform, arch, release } from "node:os";
import { join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import assert from "node:assert/strict";

const [beforePath, afterPath, output = "benchmark-results.json"] = process.argv.slice(2);
if (!beforePath || !afterPath) throw Error("Usage: node scripts/benchmark-toolchain.mjs <baseline-checkout> <bun-checkout> [output]");
const before = resolve(beforePath), after = resolve(afterPath);
assert.notEqual(before, after);
const scratch = mkdtempSync(join(tmpdir(), "mach-benchmark-"));
const invoke = (cwd, cmd, args, env = {}) => {
  const start = performance.now();
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", env: { ...process.env, ...env }, timeout: 120000 });
  const ms = performance.now() - start;
  if (r.error || r.status !== 0) throw Error([cmd, ...args, r.error, r.stdout, r.stderr].join("\n"));
  return { ms: Number(ms.toFixed(2)), stdout: r.stdout.trim() };
};
const sha = cwd => invoke(cwd, "git", ["rev-parse", "HEAD"]).stdout;
const tests = ["src/modules/orders/verification/order.test.mjs", "src/modules/orders/verification/store.contract.test.mjs", "verification/acceptance/checkout.test.mjs"];
const variants = [
  { name: "npm-ts5-node", cwd: before, install: ["npm", "install", "--ignore-scripts", "--no-package-lock"], check: ["npm", "run", "typecheck"], build: ["npm", "run", "build"], test: ["node", "--test", ...tests] },
  { name: "bun-ts7-bun", cwd: after, install: ["bun", "install", "--frozen-lockfile"], check: ["bun", "run", "typecheck"], build: ["bun", "run", "build"], test: ["bun", "test", ...tests] }
];
const data = {
  schemaVersion: 1,
  environment: { platform: platform(), arch: arch(), release: release(), cpu: cpus()[0]?.model, logicalCpus: cpus().length, node: process.version, npm: invoke(before, "npm", ["--version"]).stdout, bun: invoke(after, "bun", ["--version"]).stdout },
  revisions: Object.fromEntries(variants.map(v => [v.name, sha(v.cwd)])),
  packages: Object.fromEntries(variants.map(v => [v.name, JSON.parse(readFileSync(join(v.cwd, "package.json"), "utf8")).devDependencies])),
  samples: []
};
const record = (v, stage, iteration, command, env) => {
  const [cmd, ...args] = command;
  const { ms } = invoke(v.cwd, cmd, args, env);
  data.samples.push({ variant: v.name, stage, iteration, ms });
};
const order = i => i % 2 ? [...variants].reverse() : variants;
try {
  for (let i = 0; i < 3; i++) {
    for (const v of order(i)) {
      const cache = join(scratch, v.name, String(i));
      const env = { npm_config_cache: cache, BUN_INSTALL_CACHE_DIR: cache };
      rmSync(join(v.cwd, "node_modules"), { recursive: true, force: true });
      record(v, "cold-install", i, v.install, env);
      rmSync(join(v.cwd, "node_modules"), { recursive: true, force: true });
      record(v, "warm-cache-install", i, v.install, env);
    }
  }
  // Untimed warm-up, then matched subprocess wall-time samples.
  for (const v of variants) {
    invoke(v.cwd, v.check[0], v.check.slice(1));
    invoke(v.cwd, v.build[0], v.build.slice(1));
    invoke(v.cwd, v.test[0], v.test.slice(1));
  }
  for (let i = 0; i < 5; i++) {
    for (const v of order(i)) {
      record(v, "typecheck", i, v.check);
      rmSync(join(v.cwd, "dist"), { recursive: true, force: true });
      record(v, "clean-build", i, v.build);
      record(v, "built-tests", i, v.test);
    }
  }
  writeFileSync(resolve(output), JSON.stringify(data, null, 2) + "\n");
  console.log("MACH_BENCHMARK_BEGIN");
  console.log(JSON.stringify(data));
  console.log("MACH_BENCHMARK_END");
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
