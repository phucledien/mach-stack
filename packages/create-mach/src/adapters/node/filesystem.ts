import { createHash } from "node:crypto";
import { closeSync, constants, lstatSync, mkdirSync, openSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { GenerationIO } from "../../ports/generation.ts";

export const digest = (contents: string): string => createHash("sha256").update(contents, "utf8").digest("hex");
export const io: GenerationIO = {
  join,
  realpath: realpathSync,
  stat(path) {
    const stat = lstatSync(path);
    return { directory: stat.isDirectory(), symlink: stat.isSymbolicLink(), dev: stat.dev, ino: stat.ino };
  },
  mkdirExclusive: (path) => mkdirSync(path, { mode: 0o700 }),
  writeExclusive: (path, contents) => {
    const fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600);
    try {
      writeFileSync(fd, contents, "utf8");
    } finally {
      closeSync(fd);
    }
  },
};

