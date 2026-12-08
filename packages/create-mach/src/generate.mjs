import { createHash } from "node:crypto";
import { constants, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolvePresets } from "../../preset-sdk/src/resolve.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const templateDir = "packages/create-mach/templates";
const exact = (id) => ({ id, version: "1.0.0" });
const manifest = (id, kind, dependencies = []) => ({
  schemaVersion: 1, ...exact(id), kind, dependencies, conflicts: [],
});
const catalog = [
  manifest("mach-base", "base"),
  manifest("backend", "application", [exact("mach-base")]),
];
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const portableName = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const reserved = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;

function segments(relative) {
  if (typeof relative !== "string" || !relative || relative.length > 240) throw new Error("Invalid artifact path");
  const parts = relative.split("/");
  if (parts.some((part) => !/^[A-Za-z0-9_.-]+$/.test(part)
    || part === "." || part === ".." || part.endsWith(".") || reserved.test(part))) {
    throw new Error(`Invalid artifact path: ${relative}`);
  }
  return parts;
}

function readTemplate(relative) {
  let path = repo;
  for (const part of segments(relative)) {
    path = join(path, part);
    if (lstatSync(path).isSymbolicLink()) throw new Error(`Symbolic link in template: ${relative}`);
  }
  if (!lstatSync(path).isFile()) throw new Error(`Not a template file: ${relative}`);
  return readFileSync(path, "utf8");
}

export function validatePaths(paths) {
  const names = new Map();
  for (const path of paths) {
    const parts = segments(path);
    for (let i = 1; i <= parts.length; i++) {
      const current = parts.slice(0, i).join("/");
      const key = current.toLowerCase();
      const isFile = i === parts.length;
      const previous = names.get(key);
      if (previous && (previous.current !== current || previous.isFile || isFile)) {
        throw new Error(`Conflicting artifact paths: ${previous.current}, ${path}`);
      }
      names.set(key, {current, isFile});
    }
  }
}

export function planProject(name, preset) {
  if (typeof name !== "string" || name.length > 64 || !portableName.test(name)
    || name.trim() !== name || reserved.test(name)) throw new Error("Use a lowercase kebab-case project name (max 64 characters)");
  if (preset !== "backend") throw new Error("Only the built-in backend preset is supported");
  const presets = resolvePresets(catalog, [exact(preset)]).map(({id, version}) => ({id, version}));
  const templates = JSON.parse(readTemplate(`${templateDir}/ecommerce-files.json`));
  if (!Array.isArray(templates) || templates.some((path) => typeof path !== "string")) {
    throw new Error("Invalid built-in template list");
  }

  const paths = [...templates, ".gitignore", "biome.json", "LICENSE", "package.json", "bun.lock",
    "README.md", "mach.config.json", "mach.lock.json"];
  validatePaths(paths);
  const pkg = JSON.parse(readTemplate(`${templateDir}/package.json.txt`));
  const lock = readTemplate(`${templateDir}/bun.lock.txt`);
  const placeholder = '"name": "mach-backend-template"';
  if (lock.split(placeholder).length !== 2) throw new Error("Standalone lockfile marker missing or ambiguous");

  const files = new Map(templates.map((path) => [path, readTemplate(`examples/ecommerce/${path}`)]));
  for (const path of [".gitignore", "biome.json", "LICENSE"]) files.set(path, readTemplate(path));
  files.set("package.json", json({...pkg, name}));
  files.set("bun.lock", lock.replace(placeholder, `"name": "${name}"`));
  files.set("README.md", `# ${name}\n\nStandalone Mạch backend example. Requires Bun 1.4.5 and Node 22+.\n\n\`\`\`sh\nbun install --frozen-lockfile\nbun run verify\nbun run demo\n\`\`\`\n`);
  files.set("mach.config.json", json({schemaVersion: 1, name, preset, presets}));
  const artifacts = [...files.keys()].sort().map((path) => ({
    path, sha256: createHash("sha256").update(files.get(path), "utf8").digest("hex"),
  }));
  files.set("mach.lock.json", json({schemaVersion: 1, presets, artifacts}));
  return new Map([...files.keys()].sort().map((path) => [path, files.get(path)]));
}

export function generateProject(cwd, name, preset) {
  const files = planProject(name, preset);
  const destination = join(realpathSync(cwd), name);
  // Refuse every existing destination, including empty directories and symlinks.
  mkdirSync(destination, {mode: 0o700});
  const identity = lstatSync(destination);
  const createdDirs = new Set([destination]);
  for (const [relative, contents] of files) {
    const parts = segments(relative);
    const file = parts.pop();
    const current = lstatSync(destination);
    if (!current.isDirectory() || current.dev !== identity.dev || current.ino !== identity.ino) {
      throw new Error("Output directory changed during generation");
    }
    let dir = destination;
    for (const part of parts) {
      dir = join(dir, part);
      if (!createdDirs.has(dir)) {
        mkdirSync(dir, {mode: 0o700});
        createdDirs.add(dir);
      }
      const stat = lstatSync(dir);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Output directory changed during generation");
    }
    writeFileSync(join(dir, file), contents, {
      flag: constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0),
      mode: 0o600,
    });
  }
  return destination;
}
