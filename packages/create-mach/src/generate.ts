import { createHash } from "node:crypto";
import { constants, lstatSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { collectTemplateInputs, planProject as plan, writeProject, validatePaths } from "./generation-core.ts";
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
  writeExclusive: (path, contents) => writeFileSync(path, contents, {
    flag: constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0),
    mode: 0o600,
  }),
};

export { validatePaths };
export const templateInputs = () => collectTemplateInputs(readTemplate);
export function planProject(name: string, preset: string, language?: string): Map<string, string> {
  return plan(name, preset, language, readTemplate, digest);
}
export function generateProject(cwd: string, name: string, preset: string, language?: string): string {
  return writeProject(cwd, name, planProject(name, preset, language), io);
}
