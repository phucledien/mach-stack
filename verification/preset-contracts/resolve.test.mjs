import assert from "node:assert/strict";
import { test } from "node:test";
import { parseManifest } from "../../packages/preset-sdk/src/manifest.ts";
import { resolvePresets } from "../../packages/preset-sdk/src/resolve.ts";

const ref = (id, version = "1.0.0") => ({ id, version });
const manifest = (id, extra = {}) => ({ schemaVersion: 1, ...ref(id), kind: "capability", dependencies: [], conflicts: [], ...extra });
const error = (code, fn) => assert.throws(fn, { code });

test("diamond graph is stable across catalog, root and dependency permutations", () => {
  const base = manifest("base", { kind: "base" });
  const a = manifest("a", { dependencies: [ref("base")] });
  const b = manifest("b", { dependencies: [ref("base")] });
  const app = manifest("app", { kind: "application", dependencies: [ref("b"), ref("a")] });
  const first = resolvePresets([app, b, a, base], [ref("app"), ref("b")]);
  const second = resolvePresets([base, a, b, { ...app, dependencies: [...app.dependencies].reverse() }], [ref("b"), ref("app")]);
  assert.deepEqual(first, second);
  assert.deepEqual(first.map((entry) => entry.id), ["base", "a", "b", "app"]);
  assert.equal(Object.isFrozen(first), true);
  assert.equal(Object.isFrozen(first[3].dependencies), true);
});

test("normalization does not mutate inputs; duplicate roots are idempotent", () => {
  const input = manifest("app", { dependencies: [ref("b"), ref("a")] });
  const before = JSON.stringify(input);
  assert.equal(resolvePresets([input, manifest("a"), manifest("b")], [ref("app"), ref("app")]).length, 3);
  assert.equal(JSON.stringify(input), before);
});

test("unknown schema, fields, invalid ids, versions and duplicates fail closed", () => {
  for (const input of [null, [], manifest("../bad"), manifest("a", { version: "^1.0.0" }), manifest("a", { version: "1.0.0\n" }), manifest("a", { schemaVersion: 2 }), manifest("a", { kind: "unknown" }), manifest("a", { executable: true }), manifest("a", { dependencies: [ref("b"), ref("b", "2.0.0")] }), manifest("a", { conflicts: ["a"] }), manifest("a", { conflicts: ["b", "b"] })]) {
    error("MANIFEST_INVALID", () => parseManifest(input));
  }
});

test("duplicate catalog identities are rejected even when unselected", () => {
  error("DUPLICATE_MANIFEST", () => resolvePresets([manifest("a"), manifest("a")], []));
});

test("missing root or transitive dependency is rejected", () => {
  error("MISSING_DEPENDENCY", () => resolvePresets([], [ref("a")]));
  error("MISSING_DEPENDENCY", () => resolvePresets([manifest("a", { dependencies: [ref("b")] })], [ref("a")]));
});

test("self and transitive cycles are rejected", () => {
  error("DEPENDENCY_CYCLE", () => resolvePresets([manifest("a", { dependencies: [ref("a")] })], [ref("a")]));
  error("DEPENDENCY_CYCLE", () => resolvePresets([manifest("a", { dependencies: [ref("b")] }), manifest("b", { dependencies: [ref("a")] })], [ref("a")]));
});

test("exact incompatible versions cannot coexist", () => {
  error("VERSION_CONFLICT", () => resolvePresets([manifest("a"), manifest("a", { version: "2.0.0" }), manifest("b", { dependencies: [ref("a", "2.0.0")] })], [ref("a"), ref("b")]));
});

test("one-sided conflicts are rejected regardless of root order; unselected conflicts are allowed", () => {
  const catalog = [manifest("a", { conflicts: ["b"] }), manifest("b")];
  for (const roots of [[ref("a"), ref("b")], [ref("b"), ref("a")]]) error("PRESET_CONFLICT", () => resolvePresets(catalog, roots));
  assert.equal(resolvePresets(catalog, [ref("a")]).length, 1);
});
