import assert from "node:assert/strict";
import { test } from "node:test";
import { requiredVerificationPlan } from "@mach-stack/create-mach/node";
import { isolatedContainerArgs, isolatedManifest } from "../../packages/mach-verify/src/domain/isolated-gates.ts";
const image = "sha256:" + "a".repeat(64), name = "mach-gate-" + "a".repeat(36);
const gate = { id: "test", argv: ["tool", "literal; arg"], cwd: "src", timeoutMs: 1000 };
test("isolated gate args pin image and constrain resources without interpreting argv", () => {
  const args = isolatedContainerArgs(image, "/private/tree", name, 1001, 1001, gate);
  for (const pair of [["--network", "none"], ["--pull", "never"], ["--cap-drop", "ALL"], ["--user", "1001:1001"], ["--pids-limit", "128"]]) {
    assert.equal(args[args.indexOf(pair[0]) + 1], pair[1]);
  }
  assert.ok(args.includes("--read-only"));
  assert.equal(args.filter(a => a === "--mount").length, 1);
  assert.ok(args.includes("type=bind,src=/private/tree,dst=/snapshot,readonly,bind-propagation=rprivate"));
  assert.deepEqual(args.slice(-3), ["/work/src", "tool", "literal; arg"]);
  assert.throws(() => isolatedContainerArgs("latest", "/private/tree", name, 1001, 1001, gate));
  assert.throws(() => isolatedContainerArgs(image, "/private,tree", name, 1001, 1001, gate));
  assert.throws(() => isolatedContainerArgs(image, "/private/tree", name, 0, 1001, gate));
});
test("manifest must be complete valid data; no shell or extra options", () => {
  assert.deepEqual(isolatedManifest({ version: 1, gates: [gate] }), { version: 1, gates: [gate] });
  for (const value of [
    { version: 1, gates: [] }, { version: 1, gates: [{ ...gate, shell: true }] },
    { version: 1, gates: [{ ...gate, argv: ["-x"] }] }, { version: 1, gates: [{ ...gate, cwd: "../" }] },
    { version: 1, gates: [{ ...gate, argv: ["tool", "x".repeat(4097)] }] },
  ]) assert.throws(() => isolatedManifest(value));
});

test("both built-in required plans retain all gates and their exact argv", () => {
  for (const language of ["typescript", "go"]) {
    const plan = requiredVerificationPlan({ language, preset: "backend" });
    assert.deepEqual(isolatedManifest(plan.manifest), plan.manifest);
  }
});
