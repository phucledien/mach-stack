import assert from "node:assert/strict";
import { test } from "node:test";
import { createDeclarativeLayerEvaluator } from "../../packages/mach-architect/src/check.mjs";

const policy = {
  version: 1,
  layers: [
    { name: "domain", roots: ["domain"], pure: true },
    { name: "infra", roots: ["infra"] },
  ],
  allow: [{ from: "infra", to: "domain" }],
};

test("file and package adapters agree on policy without sharing compiler details", () => {
  const rules = createDeclarativeLayerEvaluator(policy);
  const packageDomain = { kind: "package", path: "domain" };
  const packageInfra = { kind: "package", path: "infra/storage" };
  const fileDomain = { kind: "file", path: "domain/order.ts" };
  const fileInfra = { kind: "file", path: "infra/storage/cache.ts" };
  for (const unit of [packageDomain, packageInfra, fileDomain, fileInfra]) {
    assert.equal(rules.inspectNode(unit), undefined);
  }
  assert.equal(rules.isPure(packageDomain), true);
  assert.equal(rules.isPure(fileDomain), true);
  assert.equal(rules.isPure(packageInfra), false);
  assert.equal(
    rules.inspectEdge({
      from: packageInfra,
      to: packageDomain,
      specifier: "example.test/project/domain",
    }),
    undefined,
  );
  assert.equal(
    rules.inspectEdge({
      from: fileInfra,
      to: fileDomain,
      specifier: "../../domain/order.js",
    }),
    undefined,
  );

  const packageFinding = rules.inspectEdge({
    from: packageDomain,
    to: packageInfra,
    specifier: "example.test/project/infra/storage",
  });
  assert.deepEqual(packageFinding, {
    code: "ARCH-001",
    message: "domain -> infra/storage: forbidden dependency (domain -> infra)",
    file: "domain",
    line: null,
    column: null,
  });
  const fileFinding = rules.inspectEdge({
    from: fileDomain,
    to: fileInfra,
    specifier: "../infra/storage/cache.js",
    location: { file: fileDomain.path, line: 3, column: 1 },
  });
  assert.equal(fileFinding.code, packageFinding.code);
  assert.deepEqual(
    [fileFinding.file, fileFinding.line, fileFinding.column],
    ["domain/order.ts", 3, 1],
  );
});

test("package roots are literal directory boundaries, not module names", () => {
  const rules = createDeclarativeLayerEvaluator(policy);
  assert.deepEqual(
    rules.inspectNode({ kind: "package", path: "domain-extra" }),
    {
      code: "ARCH-007",
      message: "domain-extra: no configured layer",
      file: "domain-extra",
      line: null,
      column: null,
    },
  );
  assert.throws(
    () => rules.inspectNode({ kind: "archive", path: "domain" }),
    /Unsupported architecture node kind/,
  );
  assert.equal(
    rules.inspectEdge({
      from: { kind: "package", path: "domain" },
      to: { kind: "package", path: "infra" },
      specifier: "@looks-like-domain",
    }).code,
    "ARCH-001",
  );
});
