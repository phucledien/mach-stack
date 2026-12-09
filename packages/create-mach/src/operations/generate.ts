import { segments, validatePaths } from "../domain/paths.ts";
import type { Digest, GenerationIO } from "../ports/generation.ts";
import type { TemplateReader, LanguageRegistry } from "../../../preset-sdk/src/index.ts";

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
const portableName = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const reserved = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;

export function collectTemplateInputs(readTemplate: TemplateReader, registry: LanguageRegistry): string[] {
  return [
    ...new Set(registry.list().flatMap(({ planner }) => planner.assets(readTemplate))),
  ].sort();
}

export function planProject(name: string, preset: string, language: string | undefined, readTemplate: TemplateReader, digest: Digest, registry: LanguageRegistry): Map<string, string> {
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
  const { planner } = registry.resolve({ language: language === undefined ? registry.defaultLanguage : language, preset });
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
