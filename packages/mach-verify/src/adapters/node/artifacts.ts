import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
} from "node:fs";
import path from "node:path";
import type { Stats } from "node:fs";
import type { EvidenceKind, FileEvidence } from "../../ports/verification.ts";

import { captureFileEvidenceCore } from "../../operations/artifacts.ts";
export { normalizeEvidencePaths } from "../../operations/artifacts.ts";
const MAX_FILE_BYTES = 32 * 1024 * 1024;

function locate(root: string, file: string): string {
  let target = root;
  const parts = file.split("/");
  for (const [i, part] of parts.entries()) {
    target = path.join(target, part);
    const stat = lstatSync(target);
    const last = i === parts.length - 1;
    if (last ? !stat.isFile() || stat.nlink !== 1 : !stat.isDirectory()) {
      throw new Error(
        "expected a regular, single-link file with no symlink components",
      );
    }
  }
  return target;
}

function unchanged(before: Stats, after: Stats): boolean {
  return (
    before.dev === after.dev &&
    before.ino === after.ino &&
    before.size === after.size &&
    before.mtimeMs === after.mtimeMs &&
    before.ctimeMs === after.ctimeMs &&
    after.nlink === 1
  );
}

export function captureFileEvidence(root: string, paths: unknown, kind: EvidenceKind): FileEvidence[] {
  const buffer = Buffer.allocUnsafe(64 * 1024);
  return captureFileEvidenceCore(root, paths, kind, (root, file, remaining, kind) => {
    try {
      const target = locate(root, file);
      const flags =
        constants.O_RDONLY |
        (constants.O_NOFOLLOW ?? 0) |
        (constants.O_NONBLOCK ?? 0);
      const fd = openSync(target, flags);
      try {
        const before = fstatSync(fd);
        if (!before.isFile() || before.nlink !== 1) {
          throw new Error("expected a regular, single-link file");
        }
        if (before.size > MAX_FILE_BYTES || before.size > remaining) {
          throw new Error(`${kind} byte limit exceeded`);
        }
        const hash = createHash("sha256");
        let bytes = 0;
        while (bytes < before.size) {
          const count = readSync(
            fd,
            buffer,
            0,
            Math.min(buffer.length, before.size - bytes),
            null,
          );
          if (count === 0) throw new Error("file changed while hashing");
          hash.update(buffer.subarray(0, count));
          bytes += count;
        }
        if (
          !unchanged(before, fstatSync(fd)) ||
          !unchanged(before, lstatSync(locate(root, file)))
        ) {
          throw new Error("file changed while hashing");
        }
        return { path: file, bytes, sha256: hash.digest("hex") };
      } finally {
        closeSync(fd);
      }
    } catch (error) {
      throw new Error(
        `${kind === "input" ? "Input" : "Artifact"} ${file}: ${error instanceof Error ? ("code" in error ? error.code ?? error.message : error.message) : String(error)}`,
        {
          cause: error,
        },
      );
    }
  });
}
