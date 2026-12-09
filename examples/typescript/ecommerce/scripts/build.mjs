import { rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const entries = [...new Bun.Glob("src/**/*.ts").scanSync({ cwd: root })].sort();
if (entries.length === 0) throw new Error("No TypeScript sources found");
rmSync(new URL("../dist/", import.meta.url), { recursive: true, force: true });
const result = spawnSync(process.execPath, [
  "build", "--no-bundle", "--target=node", "--format=esm",
  "--root=src", "--outdir=dist", ...entries,
], { cwd: root, stdio: "inherit" });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
