import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { generateProject, requiredVerificationPlan } from "@mach-stack/create-mach/node";
import { runIsolatedRequiredGates } from "@mach-stack/verify/node";

const inRepo = (file) => fileURLToPath(new URL("../../../" + file, import.meta.url));
const executable = (name) => execFileSync("which", [name], { encoding: "utf8" }).trim();

function fixture(t, language) {
  const root = mkdtempSync(join(tmpdir(), "mach-isolated-parity-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const app = generateProject(root, "isolated-" + language, "backend", language);
  const repository = join(root, "objects.git"), workspaceParent = join(root, "staging");
  const context = join(root, "image-context");
  mkdirSync(workspaceParent); mkdirSync(context);
  const dockerExecutable = executable("docker"), gitExecutable = executable("git");
  const git = (...args) => execFileSync(gitExecutable, args, { cwd: app, encoding: "utf8" }).trim();
  const docker = (...args) => execFileSync(dockerExecutable, args, {
    encoding: "utf8", timeout: 300_000, maxBuffer: 8 * 1024 * 1024,
  }).trim();
  const tag = "mach-parity-" + language + ":" + root.split("-").at(-1).toLowerCase();
  t.after(() => { try { docker("image", "rm", tag); } catch { /* fixture may fail before building */ } });
  // Acquisition is a separate trusted setup step. Only freshly generated
  // approved inputs enter the build context, before candidate mutations.
  if (language === "typescript") {
    copyFileSync(join(app, "package.json"), join(context, "package.json"));
    copyFileSync(join(app, "bun.lock"), join(context, "bun.lock"));
    copyFileSync(executable("bun"), join(context, "bun"));
  }
  docker("build", "--pull", "--tag", tag, "--file",
    inRepo("languages/" + language + "/verification/isolated.Dockerfile"), context);
  const image = docker("image", "inspect", "--format", "{{.Id}}", tag);
  assert.match(image, /^sha256:[a-f0-9]{64}$/);
  const commit = (message) => {
    git("add", "-A"); git("-c", "commit.gpgsign=false", "commit", "-qm", message);
    return git("rev-parse", "HEAD");
  };
  git("init", "-q"); git("config", "user.name", "Fixture"); git("config", "user.email", "fixture@example.invalid");
  const base = commit("generated trusted baseline");
  git("clone", "-q", "--bare", app, repository);
  const push = () => git("push", "-q", repository, "HEAD:refs/heads/candidate");
  const paths = language === "typescript"
    ? ["package.json", "bun.lock", "bunfig.toml", "tsconfig.json", "biome.json", "mach.config.json", "mach.lock.json", "mach.gates.json",
      "src/modules/orders/verification", "scripts", "verification", ".github", "node_modules", "dist"]
    : ["go.mod", "go.sum", "go.work", "mach.architect.json", "mach.gates.json", "mach.config.json", "mach.lock.json", "internal/app/http_test.go", ".github"];
  const trees = new Set(["src/modules/orders/verification", "scripts", "verification", ".github", "node_modules", "dist"]);
  const policy = { version: 1, project: "acme/" + language, revision: base,
    rules: paths.map(path => ({ path, kind: trees.has(path) ? "tree" : "file", owner: "acme/security" })) };
  const plan = requiredVerificationPlan({ language, preset: "backend" });
  const run = (head, approvals = []) => {
    const result = runIsolatedRequiredGates({
      snapshot: { repository, workspaceParent, gitExecutable, base, head, policy, approvals },
      dockerExecutable, image, requiredManifest: plan.manifest, profile: language + "-backend-v1",
    });
    assert.deepEqual(readdirSync(workspaceParent), []);
    if (result.status === "executed") {
      assert.equal(result.tree, git("rev-parse", head + "^{tree}"));
      assert.equal(result.image, image);
      assert.equal(result.profile, language + "-backend-v1");
      assert.deepEqual(result.report.gates.map(g => g.id), plan.manifest.gates.map(g => g.id));
      console.log(JSON.stringify({ language, head, tree: result.tree, image, profile: result.profile,
        gates: result.report.gates.map(g => ({ id: g.id, status: g.status, exitCode: g.exitCode })) }));
    }
    return result;
  };
  return { app, base, policy, commit, push, run };
}
function passed(result) {
  assert.equal(result.status, "executed");
  assert.equal(result.report.status, "passed", JSON.stringify(result.report));
  assert.ok(result.report.gates.every(g => g.status === "passed"));
}
function fails(result, id) {
  assert.equal(result.status, "executed");
  assert.equal(result.report.status, "failed", JSON.stringify(result.report));
  assert.equal(result.report.gates.find(g => g.id === id)?.status, "failed", JSON.stringify(result.report));
}

test("generated TypeScript backend: all exact gates offline, architecture and behavioral rejection", { timeout: 900_000 }, t => {
  const f = fixture(t, "typescript");
  passed(f.run(f.base));
  const file = join(f.app, "src/modules/orders/domain/state-machine.ts");
  const original = readFileSync(file, "utf8");
  const broken = original.replace('  if (now < order.createdAt) return err("INVALID_TIME");\n', "");
  assert.notEqual(broken, original);
  writeFileSync(file, broken);
  writeFileSync(join(f.app, "src/kernel/illegal.ts"), 'import "../app/composition.js";\n');
  const bad = f.commit("compiler-legal architecture and invariant regression"); f.push();
  const result = f.run(bad);
  fails(result, "architecture"); fails(result, "test"); fails(result, "test-node");
  assert.equal(result.report.gates.find(g => g.id === "typecheck-tsc").status, "passed", JSON.stringify(result.report));
  // Return source to the approved baseline and modify only the lockfile.
  writeFileSync(file, original); rmSync(join(f.app, "src/kernel/illegal.ts"));
  const lock = join(f.app, "bun.lock");
  writeFileSync(lock, readFileSync(lock, "utf8") + "\n");
  const mismatch = f.commit("unapproved dependency bytes"); f.push();
  assert.equal(f.run(mismatch).status, "denied");
  const approval = { version: 1, project: f.policy.project, policyRevision: f.base,
    base: f.base, head: mismatch, owner: "acme/security", paths: ["bun.lock"] };
  const deniedInputs = f.run(mismatch, [approval]);
  assert.equal(deniedInputs.status, "executed");
  assert.equal(deniedInputs.report.status, "failed");
  for (const gate of deniedInputs.report.gates) {
    assert.equal(gate.status, "failed", JSON.stringify(gate));
    assert.match(gate.stderr.text, /offline dependency inputs mismatch/);
  }
});

test("generated Go backend: all native gates offline, compiler-legal behavioral rejection", { timeout: 900_000 }, t => {
  const f = fixture(t, "go");
  passed(f.run(f.base));
  const file = join(f.app, "internal/domain/quote.go");
  const original = readFileSync(file, "utf8");
  const broken = original.replace("return quantity * unitCents, nil", "return quantity * unitCents + 1, nil");
  assert.notEqual(broken, original);
  writeFileSync(file, broken);
  const bad = f.commit("compiler-legal quote regression"); f.push();
  const result = f.run(bad);
  fails(result, "go-test");
  assert.equal(result.report.gates.find(g => g.id === "go-build").status, "passed", JSON.stringify(result.report));
});
