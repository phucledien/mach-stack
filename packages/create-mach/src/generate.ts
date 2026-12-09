import { createHash } from "node:crypto";
import { closeSync, constants, lstatSync, mkdirSync, openSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { collectTemplateInputs, planProject as plan, writeProject, validatePaths } from "./generation-core.ts";
import { builtInLanguages } from "../../preset-sdk/src/built-in-languages.ts";
import { readTemplate } from "./assets.ts";
import type { GenerationIO } from "./generation-core.ts";

const digest = (contents: string): string => createHash("sha256").update(contents, "utf8").digest("hex");
const io: GenerationIO = {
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

export { validatePaths };
export const templateInputs = () => collectTemplateInputs(readTemplate, builtInLanguages);
export function planProject(name: string, preset: string, language?: string): Map<string, string> {
  return plan(name, preset, language, readTemplate, digest, builtInLanguages);
}
export function generateProject(cwd: string, name: string, preset: string, language?: string): string {
  return writeProject(cwd, name, planProject(name, preset, language), io);
}
