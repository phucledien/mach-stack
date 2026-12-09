import { segments } from "./paths.ts";
import { builtInLanguages } from "../../preset-sdk/src/built-in-languages.ts";
import type { TemplateReader } from "../../preset-sdk/src/language-types.ts";

export type Digest = (contents: string) => string;
export type DirectoryIdentity = Readonly<{ directory: boolean; symlink: boolean; dev: number; ino: number }>;
export type GenerationIO = Readonly<{
  join: (...parts: string[]) => string;
  realpath: (path: string) => string;
  stat: (path: string) => DirectoryIdentity;
  mkdirExclusive: (path: string) => void;
  writeExclusive: (path: string, contents: string) => void;
}>;

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
const portableName = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const reserved = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;

export function validatePaths(paths: readonly string[]): void {
  const names = new Map<string, { current: string; isFile: boolean }>();
  for (const path of paths) {
    const parts = segments(path);
    for (let i = 1; i <= parts.length; i++) {
      const current = parts.slice(0, i).join("/");
      const key = current.toLowerCase();
      const isFile = i === parts.length;
      const previous = names.get(key);
      if (
        previous &&
        (previous.current !== current || previous.isFile || isFile)
      ) {
        throw new Error(
          `Conflicting artifact paths: ${previous.current}, ${path}`,
        );
      }
      names.set(key, { current, isFile });
    }
  }
}

export function collectTemplateInputs(readTemplate: TemplateReader): string[] {
  return [
    ...new Set(builtInLanguages.list().flatMap(({ planner }) => planner.assets(readTemplate))),
  ].sort();
}

export function planProject(name: string, preset: string, language: string | undefined, readTemplate: TemplateReader, digest: Digest): Map<string, string> {
  if (
    typeof name !== "string" ||
    name.length > 64 ||
    !portableName.test(name) ||
    name.trim() !== name ||
    reserved.test(name)
  )
    throw new Error(
      "Use a lowercase kebab-case project name (max 64 characters)",
    );
  const { planner } = builtInLanguages.resolve({ language: language === undefined ? builtInLanguages.defaultLanguage : language, preset });
  const {
    files,
    presets,
    lockFields = {},
  } = planner.plan(name, preset, validatePaths, readTemplate);
  validatePaths([...files.keys(), "mach.lock.json"]);
  const ordered = [...files.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  const artifacts = ordered.map(([path, contents]) => ({ path, sha256: digest(contents) }));
  files.set(
    "mach.lock.json",
    json({ schemaVersion: 1, ...lockFields, presets, artifacts }),
  );
  return new Map(
    [...files.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0),
  );
}

export function writeProject(cwd: string, name: string, files: ReadonlyMap<string, string>, fs: GenerationIO): string {
  const destination = fs.join(fs.realpath(cwd), name);
  // Refuse every existing destination, including empty directories and symlinks.
  fs.mkdirExclusive(destination);
  const identity = fs.stat(destination);
  const createdDirs = new Set([destination]);
  for (const [relative, contents] of files) {
    const parts = segments(relative);
    const file = parts.pop();
    if (file === undefined) throw new Error("Invalid artifact path");
    const current = fs.stat(destination);
    if (
      !current.directory ||
      current.dev !== identity.dev ||
      current.ino !== identity.ino
    ) {
      throw new Error("Output directory changed during generation");
    }
    let dir = destination;
    for (const part of parts) {
      dir = fs.join(dir, part);
      if (!createdDirs.has(dir)) {
        fs.mkdirExclusive(dir);
        createdDirs.add(dir);
      }
      const stat = fs.stat(dir);
      if (!stat.directory || stat.symlink)
        throw new Error("Output directory changed during generation");
    }
    fs.writeExclusive(fs.join(dir, file), contents);
  }
  return destination;
}
