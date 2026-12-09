import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { createDeclarativeLayerEvaluator } from "../../../packages/mach-architect/src/check.mjs";

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const localChild = (root, dir) => {
  const relative = path.relative(root, realpathSync(dir));
  if (
    path.isAbsolute(relative) ||
    relative === ".." ||
    relative.startsWith(".." + path.sep)
  ) {
    throw new Error("Go package lies outside the selected module");
  }
  return relative.split(path.sep).join("/") || ".";
};

export function goProofEnv() {
  return {
    ...process.env,
    CGO_ENABLED: "0",
    GOENV: "off",
    GOFLAGS: "",
    GONOPROXY: "none",
    GOPROXY: "off",
    GOSUMDB: "off",
    GOTOOLCHAIN: "local",
    GOVCS: "*:off",
    GOWORK: "off",
  };
}

function observeGo(root) {
  const result = spawnSync(
    "go",
    ["list", "-mod=readonly", "-buildvcs=false", "-json", "./..."],
    {
      cwd: root,
      env: goProofEnv(),
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
      timeout: 30_000,
    },
  );
  if (result.error || result.status !== 0) {
    throw new Error(
      `Go package discovery failed: ${result.error?.message ?? (result.stderr.trim() || result.status)}`,
    );
  }
  let packages;
  try {
    // go list prints one complete JSON object per package, not an array.
    const output = result.stdout.trim();
    packages = output
      ? output.split(/\r?\n(?=\{)/).map((record) => JSON.parse(record))
      : [];
  } catch (error) {
    throw new Error("Invalid Go package discovery output", { cause: error });
  }
  if (packages.length === 0)
    throw new Error("No Go packages found in the selected module");

  const nodes = new Map();
  const imports = new Map();
  let modulePath;
  for (const pkg of packages) {
    if (
      !pkg ||
      !pkg.Module?.Main ||
      typeof pkg.Module.Path !== "string" ||
      !pkg.Module.Path ||
      typeof pkg.Module.Dir !== "string" ||
      realpathSync(pkg.Module.Dir) !== root ||
      typeof pkg.ImportPath !== "string" ||
      typeof pkg.Dir !== "string" ||
      pkg.Error ||
      pkg.Incomplete
    ) {
      throw new Error(
        "Invalid package or package not in the selected Go module",
      );
    }
    modulePath ??= pkg.Module.Path;
    if (
      modulePath !== pkg.Module.Path ||
      (pkg.ImportPath !== modulePath &&
        !pkg.ImportPath.startsWith(modulePath + "/")) ||
      nodes.has(pkg.ImportPath) ||
      (pkg.Imports !== undefined &&
        (!Array.isArray(pkg.Imports) ||
          pkg.Imports.some((id) => typeof id !== "string")))
    ) {
      throw new Error("Inconsistent Go package discovery output");
    }
    nodes.set(pkg.ImportPath, {
      kind: "package",
      path: localChild(root, pkg.Dir),
    });
    imports.set(pkg.ImportPath, pkg.Imports ?? []);
  }

  const observations = [];
  for (const from of [...nodes.keys()].sort(compare)) {
    for (const to of [...new Set(imports.get(from))].sort(compare)) {
      const target = nodes.get(to);
      if (target)
        observations.push({ from: nodes.get(from), to: target, specifier: to });
      else if (to === modulePath || to.startsWith(modulePath + "/")) {
        throw new Error(`Go package not in discovered inventory: ${to}`);
      }
    }
  }
  return {
    nodes: [...nodes.values()].sort((a, b) => compare(a.path, b.path)),
    observations,
  };
}

export function checkGoArchitecture(moduleRoot, policyFile) {
  const root = realpathSync(moduleRoot);
  if (
    !statSync(path.join(root, "go.mod"), { throwIfNoEntry: false })?.isFile()
  ) {
    throw new Error("Expected an explicit Go module root containing go.mod");
  }
  const rules = createDeclarativeLayerEvaluator(
    JSON.parse(readFileSync(policyFile, "utf8")),
  );
  const { nodes, observations } = observeGo(root);
  const diagnostics = [
    ...nodes.map((node) => rules.inspectNode(node)),
    ...observations.map((edge) => rules.inspectEdge(edge)),
  ].filter(Boolean);
  return {
    language: "go",
    packages: nodes.map((node) => node.path),
    diagnostics,
  };
}
