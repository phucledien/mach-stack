import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { captureFileEvidence } from "./artifacts.mjs";
import { runGates } from "./runner.mjs";
import { issueReceiptCore, checkReceiptCore, checkReceiptWithToolsCore } from "./receipt.ts";

function git(root, ...args) {
  // Ignore caller Git overrides that could select a different index or worktree.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
  );
  return execFileSync(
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
      encoding: "utf8",
      timeout: 10_000,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
}


const io = {
  git, realpath: realpathSync,
  digest: (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex"),
  capture: captureFileEvidence,
  runGates,
};
export const issueReceipt = (root, manifest, expectedHead, selection, options) =>
  issueReceiptCore(root, manifest, expectedHead, selection, options, io);
export const checkReceipt = (root, manifest, expectedHead, receipt, selection, options) =>
  checkReceiptCore(root, manifest, expectedHead, receipt, selection, options, io);
export const checkReceiptWithTools = (root, manifest, expectedHead, receipt, selection, options) =>
  checkReceiptWithToolsCore(root, manifest, expectedHead, receipt, selection, options, io);
