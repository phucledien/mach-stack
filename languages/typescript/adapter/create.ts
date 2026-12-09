import type { PathValidator, ProjectPlan, TemplateReader } from "@mach-stack/preset-sdk";
import { composePresets } from "@mach-stack/preset-sdk";
import type { Artifact } from "@mach-stack/preset-sdk";

const templateDir = "languages/typescript/templates";
const toolchain = { bun: "1.4.5", nodeMajor: 22 };
const repoFiles = new Set([".gitignore", "biome.json", "LICENSE"]);
const checkerAssets = new Map([
  ["scripts/architecture-core.mjs", "packages/mach-architect/src/check.mjs"],
  ["scripts/adapters/node/check.ts", "packages/mach-architect/src/adapters/node/check.ts"],
  ["scripts/domain/architecture-core.ts", "packages/mach-architect/src/domain/architecture-core.ts"],
  ["scripts/domain/architecture-types.ts", "packages/mach-architect/src/domain/architecture-types.ts"],
  ["scripts/domain/observation-contract.ts", "packages/mach-architect/src/domain/observation-contract.ts"],
  ["scripts/domain/policy.ts", "packages/mach-architect/src/domain/policy.ts"],
  ["scripts/adapters/node/policy-adapter.ts", "packages/mach-architect/src/adapters/node/policy-adapter.ts"],
  ["scripts/index.ts", "packages/mach-architect/src/index.ts"],
  ["scripts/typescript-native.ts", "languages/typescript/adapter/architect.ts"],
  ["scripts/typescript-observer.ts", "languages/typescript/adapter/typescript-observer.ts"],
]);
const templatePath = (artifact: Artifact): string => {
  if (artifact.source === "architect") {
    const file = checkerAssets.get(artifact.path);
    if (file) return file;
    throw new Error(`Unknown checker template source for ${artifact.path}`);
  }
  if (artifact.source === "repository" && repoFiles.has(artifact.path))
    return artifact.path;
  if (
    artifact.source === "ecommerce" &&
    /^(?:src\/|scripts\/|verification\/acceptance\/|tsconfig\.json$)/.test(
      artifact.path,
    )
  ) {
    return `examples/typescript/ecommerce/${artifact.path}`;
  }
  throw new Error(`Unknown template source for ${artifact.path}`);
};
const manifests = ["base", "backend"].map(
  (id) => `languages/typescript/presets/${id}.json`,
);
const loadCatalog = (readTemplate: TemplateReader): unknown[] =>
  manifests.map((file): unknown => JSON.parse(readTemplate(file)));
const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

function rewriteImport(files: Map<string, string>, path: string, original: string, target: string): void {
  const source = files.get(path);
  if (source === undefined || source.split(original).length !== 2)
    throw new Error(`Checker import missing or ambiguous: ${path}`);
  files.set(path, source.replace(original, target));
}

function hasScripts(value: unknown): value is Record<string, unknown> & { scripts: Record<string, string> } {
  if (value === null || typeof value !== "object" || Array.isArray(value) || !("scripts" in value)) return false;
  const scripts = value.scripts;
  return scripts !== null && typeof scripts === "object" && !Array.isArray(scripts) &&
    Object.values(scripts).every((script) => typeof script === "string");
}

export function assets(readTemplate: TemplateReader): string[] {
  const catalog = loadCatalog(readTemplate);
  const { artifacts } = composePresets(catalog, [{ id: "backend", version: "1.0.0" }], toolchain);
  return [
    ...manifests,
    ...artifacts.map(templatePath),
    `${templateDir}/package.json.txt`,
    `${templateDir}/bun.lock.txt`,
  ];
}

export function plan(name: string, preset: string, validatePaths: PathValidator, readTemplate: TemplateReader): ProjectPlan {
  const catalog = loadCatalog(readTemplate);
  const {
    presets,
    artifacts: templates,
    checks,
  } = composePresets(catalog, [{ id: preset, version: "1.0.0" }], toolchain);
  const pkg: unknown = JSON.parse(readTemplate(`${templateDir}/package.json.txt`));
  if (!hasScripts(pkg)) throw new Error("Invalid package template scripts");
  const lock = readTemplate(`${templateDir}/bun.lock.txt`);
  const placeholder = '"name": "mach-backend-template"';
  if (lock.split(placeholder).length !== 2)
    throw new Error("Standalone lockfile marker missing or ambiguous");

  const contributions = templates.map((artifact): [string, string] => [
    artifact.path,
    readTemplate(templatePath(artifact)),
  ]);
  validatePaths([
    ...contributions.map(([path]) => path),
    "package.json",
    "bun.lock",
    "README.md",
    "mach.config.json",
    "mach.lock.json",
  ]);
  const files = new Map(contributions);
  rewriteImport(files, "scripts/adapters/node/check.ts", "../../../../../languages/typescript/adapter/architect.ts", "../../typescript-native.ts");
  rewriteImport(files, "scripts/typescript-native.ts", "@mach-stack/architect/core", "./index.ts");
  rewriteImport(files, "scripts/typescript-observer.ts", "@mach-stack/architect/core", "./index.ts");
  const wrapper = files.get("scripts/check-architecture.mjs");
  const importSpecifier = '"@mach-stack/architect"';
  if (wrapper === undefined || wrapper.split(importSpecifier).length !== 2)
    throw new Error("Architecture adapter import missing or ambiguous");
  files.set(
    "scripts/check-architecture.mjs",
    wrapper.replace(importSpecifier, '"./architecture-core.mjs"'),
  );
  if (checks.some((check) => !Object.hasOwn(pkg.scripts, check))) {
    throw new Error("Required verification command is missing");
  }
  const verify = checks.map((check) => `bun run ${check}`).join(" && ");
  files.set(
    "package.json",
    json({ ...pkg, name, scripts: { ...pkg.scripts, verify } }),
  );
  files.set("bun.lock", lock.replace(placeholder, `"name": "${name}"`));
  files.set(
    "README.md",
    `# ${name}\n\nStandalone Mạch backend example. Requires Bun 1.4.5 and Node 22+.\n\n\`\`\`sh\nbun install --frozen-lockfile\nbun run verify\nbun run demo\n\`\`\`\n`,
  );
  files.set(
    "mach.config.json",
    json({ schemaVersion: 1, name, preset, presets, checks }),
  );
  return { files, presets };
}
