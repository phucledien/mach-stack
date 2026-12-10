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

test("offline backend profiles preserve exact gate argv and isolation flags", () => {
  for (const language of ["typescript", "go"]) {
    const plan = requiredVerificationPlan({ language, preset: "backend" });
    for (const gate of plan.manifest.gates) {
      const plain = isolatedContainerArgs(image, "/private/tree", name, 1001, 1001, gate);
      const args = isolatedContainerArgs(image, "/private/tree", name, 1001, 1001, gate, language + "-backend-v1");
      assert.deepEqual(args.slice(-gate.argv.length), plain.slice(-gate.argv.length));
      for (const flag of ["--network", "--cap-drop", "--mount", "--user", "--pull", "--memory", "--pids-limit"]) {
        assert.equal(args[args.indexOf(flag) + 1], plain[plain.indexOf(flag) + 1]);
      }
      const bootstrap = args[args.indexOf(image) + 2];
      if (language === "typescript") {
        assert.match(bootstrap, /cmp -s \/snapshot\/bun.lock/);
        assert.equal(bootstrap.includes("bun run build &&"), gate.id === "test-node");
      } else {
        assert.ok(args.includes("GOCACHE=/tmp/go-build"));
        assert.ok(args.includes("CGO_ENABLED=0"));
      }
    }
  }
  assert.throws(() => isolatedContainerArgs(image, "/private/tree", name, 1001, 1001, gate, "unknown"));
});
