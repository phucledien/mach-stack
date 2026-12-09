import { portable } from "./protected-ownership.ts";

export type SnapshotEntry = Readonly<{
  path: string;
  mode: "040000" | "100644" | "100755";
  object: string;
}>;
export const MAX_SNAPSHOT_ENTRIES = 4096;
export const MAX_SNAPSHOT_INVENTORY = 2 * 1024 * 1024;
export const MAX_SNAPSHOT_BLOB = 8 * 1024 * 1024;
export const MAX_SNAPSHOT_BYTES = 64 * 1024 * 1024;

export function parseSnapshotInventory(raw: unknown, width: number): readonly SnapshotEntry[] {
  if ((width !== 40 && width !== 64) || typeof raw !== "string" ||
      raw.length > MAX_SNAPSHOT_INVENTORY || (raw !== "" && !raw.endsWith("\0"))) {
    throw new Error("Invalid or oversized tree inventory");
  }
  if (raw === "") return Object.freeze([]);
  const records = raw.slice(0, -1).split("\0");
  if (records.length > MAX_SNAPSHOT_ENTRIES) throw new Error("Too many tree entries");
  const seen = new Map<string, SnapshotEntry>();
  for (const record of records) {
    const match = /^(040000|100644|100755) (tree|blob) ([0-9a-f]+)\t([^\0]+)(?![\s\S])/.exec(record);
    if (!match) throw new Error("Unsupported tree entry or malformed inventory");
    const [, mode, type, object, path] = match;
    if ((mode !== "040000" && mode !== "100644" && mode !== "100755") ||
        (mode === "040000" ? type !== "tree" : type !== "blob") ||
        !object || object.length !== width || !/[1-9a-f]/.test(object) || !portable(path)) {
      throw new Error("Unsafe tree entry");
    }
    const key = path.toLowerCase();
    if (seen.has(key)) throw new Error("Duplicate or case-aliased tree entry");
    seen.set(key, Object.freeze({ path, mode, object }));
  }
  for (const entry of seen.values()) {
    const parts = entry.path.split("/");
    for (let i = 1; i < parts.length; i++) {
      const prefix = parts.slice(0, i).join("/");
      const directory = seen.get(prefix.toLowerCase());
      if (!directory || directory.path !== prefix || directory.mode !== "040000") {
        throw new Error("Missing or ambiguous parent tree");
      }
    }
  }
  return Object.freeze([...seen.values()].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}
