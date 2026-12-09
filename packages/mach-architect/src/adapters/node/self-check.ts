import { readdirSync, readFileSync, lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { isBuiltin } from "node:module";
import { createHash } from "node:crypto";
import { observeTypeScript } from "../../../../../languages/typescript/adapter/architect.ts";
import { finding } from "../../domain/architecture-types.ts";
import { evaluateTypeScriptObservation } from "../../domain/architecture-core.ts";
import { createSelfPolicy } from "../../domain/self-policy.ts";

export function checkSelfArchitecture(rootDirectory: string, config: unknown) {
  const root = realpathSync(rootDirectory);
  const policy = createSelfPolicy(config, (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex"));
  const sourceFiles: string[] = [];
  const wrappers: string[] = [];
  const relative = (file: string) => path.relative(root, file).split(path.sep).join("/");
  function scan(dir: string): void {
    if (!lstatSync(dir).isDirectory()) throw new Error(`Expected real directory: ${relative(dir)}`);
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`Symlink in tooling inventory: ${relative(file)}`);
      if (entry.isDirectory()) scan(file);
      else if (entry.isFile() && file.endsWith(".ts")) sourceFiles.push(file);
      else if (entry.isFile() && file.endsWith(".mjs")) wrappers.push(file);
      else if (/\.(?:js|cjs|jsx|tsx|cts|mts)$/.test(file)) throw new Error(`Unsupported authored source: ${relative(file)}`);
    }
  }
  for (const [container, child] of [["packages", "src"], ["languages", "adapter"]] as const) {
    const dir = path.join(root, container);
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error(`Symlink in tooling inventory: ${entry.name}`);
      if (!entry.isDirectory()) continue;
      const source = path.join(dir, entry.name, child);
      if (!lstatSync(source, { throwIfNoEntry: false })) throw new Error(`Missing tooling source directory: ${relative(source)}`);
      scan(source);
    }
  }
  const sourceSet = new Set(sourceFiles.map(relative));
  for (const file of policy.files) if (!sourceSet.has(file)) throw new Error(`Stale tooling policy file: ${file}`);
  for (const file of wrappers) {
    // Compatibility entrypoints must only re-export/import one reviewed TS file in its own directory or descendant.
    const body = readFileSync(file, "utf8").replace(/^\/\/[^\n]*\n/gm, "").trim();
    const match = /^(?:import\s+|export\s*\{[A-Za-z0-9_,\s]+\}\s*from\s+)["'](\.\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.ts)["'];?$/.exec(body);
    if (!match?.[1] || !sourceSet.has(relative(path.resolve(path.dirname(file), match[1]))))
      throw new Error(`Non-wrapper JavaScript in tooling: ${relative(file)}`);
  }
  const { envelope, order } = observeTypeScript(root, path.join(root, "tsconfig.presets.json"), policy.isPure, finding, {
    sourceFiles,
    allowUnobserved(owner, specifier, resolution) {
      if (!policy.permitsExternal(owner, specifier)) return false;
      if (specifier.startsWith(".")) {
        const expected = path.resolve(root, path.dirname(owner.path), specifier);
        return specifier.endsWith(".json") && resolution.kind === "candidate" &&
          resolution.file === expected && relative(expected).startsWith("../") === false &&
          lstatSync(expected, { throwIfNoEntry: false })?.isFile() === true && realpathSync(expected) === expected;
      }
      return isBuiltin(specifier) || (resolution.kind === "candidate" && resolution.external);
    },
  });
  return evaluateTypeScriptObservation(envelope, order, policy, false);
}
