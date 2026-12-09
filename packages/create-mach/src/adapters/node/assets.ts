import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { segments } from "../../domain/paths.ts";

const repo = fileURLToPath(new URL("../../../../../", import.meta.url));

export function readTemplate(relative: string): string {
  let path = repo;
  for (const part of segments(relative)) {
    path = join(path, part);
    if (lstatSync(path).isSymbolicLink()) throw new Error(`Symbolic link in template: ${relative}`);
  }
  if (!lstatSync(path).isFile()) throw new Error(`Not a template file: ${relative}`);
  return readFileSync(path, "utf8");
}
