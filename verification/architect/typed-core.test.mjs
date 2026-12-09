import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { createLayerEvaluator } from "../../packages/mach-architect/src/domain/policy.ts";
import { finding } from "../../packages/mach-architect/src/domain/architecture-types.ts";
import { evaluateArchitecture } from "../../packages/mach-architect/src/domain/architecture-core.ts";
import { observeTypeScriptCore } from "../../languages/typescript/adapter/typescript-observer.ts";
import { observeGoOutput, evaluateGoGraph } from "../../languages/go/adapter/go-observer.ts";
import { previewBaseline, applyBaselineCore } from "../../packages/mach-architect/src/domain/baseline.ts";

const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const config = { version: 1, layers: [{ name: "domain", roots: ["domain"], pure: true }, { name: "infra", roots: ["infra"] }], allow: [{ from: "infra", to: "domain" }] };

test("shared policy keeps fingerprint semantics and detects malformed policies", () => {
  const policy = createLayerEvaluator(config, digest);
  assert.equal(policy.fingerprint(), createLayerEvaluator({ ...config, layers: [...config.layers].reverse() }, digest).fingerprint());
  assert.throws(() => createLayerEvaluator({ ...config, allow: [{ from: "missing", to: "domain" }] }, digest), /declared layers/);
  assert.equal(policy.isPure({ kind: "file", path: "domain/order.ts" }), true);
  assert.equal(policy.isPure({ kind: "package", path: "domain" }), true);
});

test("typed TypeScript observer resolves edges, preserves diagnostics and detects cycles", () => {
  const location = (file) => ({ file, line: 1, column: 1 });
  const policy = createLayerEvaluator(config, digest);
  const source = observeTypeScriptCore({
    sourceFiles: () => ["/infra/store.ts", "/domain/order.ts"],
    relative: (file) => file.slice(1),
    resolveImport(specifier) {
      if (specifier === "external") return { kind: "external" };
      return { kind: "candidate", file: specifier, external: false };
    },
    scan(_file, relative, pure) {
      assert.equal(pure, relative.startsWith("domain/"));
      const specifiers = pure ? ["/infra/store.ts", "external", "/missing.ts"] : ["/domain/order.ts"];
      return specifiers.map((specifier) => ({ kind: "import", specifier, location: location(relative) }));
    },
  }, policy.isPure, finding);
  const report = evaluateArchitecture(source.records, source.graph, policy, true);
  assert.deepEqual(report.diagnostics.map(({ code }) => code), ["ARCH-001", "ARCH-002", "ARCH-003", "ARCH-006"]);
  const baseline = previewBaseline(report);
  const reviewed = applyBaselineCore(report, baseline);
  assert.deepEqual(reviewed.diagnostics.map(({ code }) => code), ["ARCH-002", "ARCH-003", "ARCH-006"]);
  assert.equal(reviewed.baselined.length, 1);
  assert.throws(() => applyBaselineCore(report, { ...baseline, policyFingerprint: "other" }), /fingerprint differs/);
});

test("Go observation is compiler-independent and fails closed on missing internal packages", () => {
  const root = "/repo";
  const pkg = (name, imports) => ({
    Module: { Main: true, Path: "example.test/project", Dir: root },
    ImportPath: "example.test/project/" + name,
    Dir: root + "/" + name,
    Imports: imports,
  });
  const io = { realpath: (path) => path, localChild: (_root, dir) => dir.slice(root.length + 1) };
  const domain = pkg("domain", ["example.test/project/infra", "fmt"]);
  const infra = pkg("infra", []);
  const output = [infra, domain].map((item) => JSON.stringify(item)).join("\n");
  const graph = observeGoOutput(root, output, io);
  const report = evaluateGoGraph(createLayerEvaluator(config, digest), graph.nodes, graph.observations);
  assert.deepEqual(report.packages, ["domain", "infra"]);
  assert.deepEqual(report.diagnostics.map(({ code }) => code), ["ARCH-001"]);
  assert.throws(() => observeGoOutput(root, JSON.stringify(domain), io), /not in discovered inventory/);
  assert.throws(() => observeGoOutput(root, JSON.stringify({ ...domain, Incomplete: true }), io), /Invalid package/);
});
