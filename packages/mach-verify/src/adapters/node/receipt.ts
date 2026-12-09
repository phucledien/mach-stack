import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { captureFileEvidence } from "./artifacts.ts";
import { runGates } from "./runner.ts";
import { issueReceiptCore, checkReceiptCore, checkReceiptWithToolsCore } from "../../operations/receipt.ts";
import type { ReceiptOptions } from "../../operations/receipt.ts";
import type { ReceiptIO } from "../../ports/receipt.ts";
import type { ProfileSelection } from "../../ports/verification.ts";

function git(root: string, ...args: string[]): string {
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


const io: ReceiptIO = {
  git, realpath: realpathSync,
  digest: (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex"),
  capture: captureFileEvidence,
  runGates,
};
export const issueReceipt = (root: string, manifest: unknown, expectedHead: string, selection?: ProfileSelection, options?: ReceiptOptions) =>
  issueReceiptCore(root, manifest, expectedHead, selection, options, io);
export const checkReceipt = (root: string, manifest: unknown, expectedHead: string, receipt: unknown, selection?: ProfileSelection, options?: ReceiptOptions) =>
  checkReceiptCore(root, manifest, expectedHead, receipt, selection, options, io);
export const checkReceiptWithTools = (root: string, manifest: unknown, expectedHead: string, receipt: unknown, selection?: ProfileSelection, options?: ReceiptOptions) =>
  checkReceiptWithToolsCore(root, manifest, expectedHead, receipt, selection, options, io);
