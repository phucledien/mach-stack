import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { createLayerEvaluator } from "../../../packages/mach-architect/src/index.ts";

import { observeGoOutput, evaluateGoGraph } from "./go-observer.ts";
const localChild = (root: string, dir: string): string => {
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

function observeGo(root: string) {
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
  return observeGoOutput(root, result.stdout, { realpath: realpathSync, localChild });
}

export function checkGoArchitecture(moduleRoot: string, policyFile: string) {
  const root = realpathSync(moduleRoot);
  if (
    !statSync(path.join(root, "go.mod"), { throwIfNoEntry: false })?.isFile()
  ) {
    throw new Error("Expected an explicit Go module root containing go.mod");
  }
  const rules = createLayerEvaluator(
    JSON.parse(readFileSync(policyFile, "utf8")),
    (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex"),
  );
  const { nodes, observations } = observeGo(root);
  return evaluateGoGraph(rules, nodes, observations);
}
