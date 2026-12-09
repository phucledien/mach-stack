import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const expectedFiles = ["LICENSE", "README.md", "cli.mjs", "package.json"];
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
function run(cwd: string, executable: string, argv: readonly string[]): string {
  return execFileSync(executable, [...argv], { cwd, env, encoding: "utf8", timeout: 120_000, maxBuffer: 8 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
}
function snapshot() {
  const revision = run(root, "git", ["rev-parse", "--verify", "HEAD^{commit}"]).trim();
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(revision)) throw new Error("Invalid Git revision");
  const dirty = run(root, "git", ["status", "--porcelain=v1", "--untracked-files=all", "--ignore-submodules=none"]) !== "";
  return { revision, dirty };
}
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function packRecord(value: unknown): { filename: string; files: string[] } {
  if (!Array.isArray(value) || value.length !== 1 || !object(value[0])) throw new Error("Expected one npm pack record");
  const { filename, files } = value[0];
  if (typeof filename !== "string" || !/^mach-stack-create-mach-[0-9]+\.[0-9]+\.[0-9]+\.tgz$/.test(filename) || !Array.isArray(files))
    throw new Error("Invalid npm pack record");
  const names: string[] = [];
  for (const file of files as unknown[]) {
    if (!object(file) || typeof file.path !== "string") throw new Error("Invalid packed file record");
    names.push(file.path);
  }
  names.sort();
  if (JSON.stringify(names) !== JSON.stringify(expectedFiles)) throw new Error("Unexpected packed Create files");
  return { filename, files: names };
}
function packageCreate(output: string, requireClean: boolean): void {
  const before = snapshot();
  if (requireClean && before.dirty) throw new Error("Distribution requires a clean Git worktree");
  const destination = path.resolve(output);
  // Never overwrite an existing output directory.
  mkdirSync(destination, { mode: 0o700 });
  const temporary = mkdtempSync(path.join(tmpdir(), "mach-create-package-"));
  try {
    const stage = path.join(temporary, "stage");
    run(root, "bun", [path.join(root, "packages/create-mach/build-package.mjs"), stage]);
    const manifest: unknown = JSON.parse(readFileSync(path.join(stage, "package.json"), "utf8"));
    if (!object(manifest) || manifest.name !== "@mach-stack/create-mach" ||
      manifest.dependencies !== undefined || manifest.optionalDependencies !== undefined ||
      manifest.peerDependencies !== undefined || manifest.devDependencies !== undefined)
      throw new Error("Packed generator must be standalone");
    const packed = packRecord(JSON.parse(run(stage, "npm", ["pack", "--offline", "--ignore-scripts", "--json", "--pack-destination", destination])));
    const bytes = readFileSync(path.join(destination, packed.filename));
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const toolchain = { node: process.version, bun: run(root, "bun", ["--version"]).trim(), npm: run(root, "npm", ["--version"]).trim() };
    const after = snapshot();
    if (after.revision !== before.revision || (requireClean && after.dirty)) throw new Error("Git revision or clean worktree changed during packaging");
    const evidence = { schemaVersion: 1, revision: before.revision, dirty: before.dirty || after.dirty, archive: packed.filename, bytes: bytes.length, sha256, files: packed.files, toolchain };
    writeFileSync(path.join(destination, "manifest.json"), JSON.stringify(evidence, null, 2) + "\n", { flag: "wx" });
    writeFileSync(path.join(destination, "SHA256SUMS"), `${sha256}  ${packed.filename}\n`, { flag: "wx" });
    console.log(JSON.stringify(evidence, null, 2));
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

try {
  const [output, flag, ...rest] = process.argv.slice(2);
  if (!output || output.startsWith("-") || rest.length || (flag !== undefined && flag !== "--require-clean")) throw new Error("Usage: node scripts/package-create.ts <new-output-directory> [--require-clean]");
  packageCreate(output, flag === "--require-clean");
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
