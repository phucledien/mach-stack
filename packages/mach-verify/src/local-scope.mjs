import { execFileSync } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { localScopePlanCore } from "./local-scope.ts";
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function git(root, ...args) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
  );
  return utf8.decode(
    execFileSync(
      "git",
      [
        "--no-replace-objects",
        "--no-optional-locks",
        "-c",
        "core.fsmonitor=false",
        ...args,
      ],
      {
        cwd: root,
        env,
        maxBuffer: 1024 * 1024,
        timeout: 10_000,
        stdio: ["ignore", "pipe", "pipe"],
      },
    ),
  );
}


const io = { realpath: realpathSync, git, isFile: (file) => lstatSync(file).isFile(), join: path.join };
export function localScopePlan(rootDir, manifest, base, config) {
  return localScopePlanCore(rootDir, manifest, base, config, io);
}
