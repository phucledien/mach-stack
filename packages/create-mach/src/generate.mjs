import { createHash } from "node:crypto";
import {
  constants,
  lstatSync,
  mkdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { segments } from "./paths.mjs";
import { selectAdapterPreset } from "../../preset-sdk/src/language-adapter.mjs";
import goManifest from "../../../languages/go/adapter/manifest.json" with { type: "json" };
import tsManifest from "../../../languages/typescript/adapter/manifest.json" with { type: "json" };

import { readTemplate } from "./assets.mjs";
import * as go from "../../../languages/go/adapter/create.mjs";
import * as typescript from "../../../languages/typescript/adapter/create.mjs";

const languages = new Map([
  ["typescript", { planner: typescript, manifest: tsManifest }],
  ["go", { planner: go, manifest: goManifest }],
]);
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const portableName = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const reserved = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;

export function validatePaths(paths) {
  const names = new Map();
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

export function templateInputs() {
  return [
    ...new Set([...languages.values()].flatMap(({ planner }) => planner.assets(readTemplate))),
  ].sort();
}

export function planProject(name, preset, language = "typescript") {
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
  const adapter = languages.get(language);
  if (!adapter) throw new Error("Unsupported language; use typescript or go");
  const { planner, manifest } = adapter;
  selectAdapterPreset(manifest, language, preset);
  const {
    files,
    presets,
    lockFields = {},
  } = planner.plan(name, preset, validatePaths, readTemplate);
  validatePaths([...files.keys(), "mach.lock.json"]);
  const artifacts = [...files.keys()].sort().map((path) => ({
    path,
    sha256: createHash("sha256").update(files.get(path), "utf8").digest("hex"),
  }));
  files.set(
    "mach.lock.json",
    json({ schemaVersion: 1, ...lockFields, presets, artifacts }),
  );
  return new Map(
    [...files.keys()].sort().map((path) => [path, files.get(path)]),
  );
}

export function generateProject(cwd, name, preset, language) {
  const files = planProject(name, preset, language);
  const destination = join(realpathSync(cwd), name);
  // Refuse every existing destination, including empty directories and symlinks.
  mkdirSync(destination, { mode: 0o700 });
  const identity = lstatSync(destination);
  const createdDirs = new Set([destination]);
  for (const [relative, contents] of files) {
    const parts = segments(relative);
    const file = parts.pop();
    const current = lstatSync(destination);
    if (
      !current.isDirectory() ||
      current.dev !== identity.dev ||
      current.ino !== identity.ino
    ) {
      throw new Error("Output directory changed during generation");
    }
    let dir = destination;
    for (const part of parts) {
      dir = join(dir, part);
      if (!createdDirs.has(dir)) {
        mkdirSync(dir, { mode: 0o700 });
        createdDirs.add(dir);
      }
      const stat = lstatSync(dir);
      if (!stat.isDirectory() || stat.isSymbolicLink())
        throw new Error("Output directory changed during generation");
    }
    writeFileSync(join(dir, file), contents, {
      flag:
        constants.O_WRONLY |
        constants.O_CREAT |
        constants.O_EXCL |
        (constants.O_NOFOLLOW ?? 0),
      mode: 0o600,
    });
  }
  return destination;
}
