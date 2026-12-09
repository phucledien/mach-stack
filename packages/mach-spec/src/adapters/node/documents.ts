import { closeSync, constants, fstatSync, openSync, readSync } from "node:fs";
const MAX_BYTES = 256 * 1024;
const utf8 = new TextDecoder("utf-8", { fatal: true });

export function readDocument(file: string, label = "Spec"): unknown {
  let fd: number | undefined;
  try {
    fd = openSync(file, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new Error(`${label} must be a regular file`);
    if (stat.size > MAX_BYTES) throw new Error(`${label} exceeds 256 KiB`);
    const data = Buffer.allocUnsafe(MAX_BYTES + 1);
    let bytes = 0;
    while (bytes < data.length) {
      const count = readSync(fd, data, bytes, data.length - bytes, null);
      if (!count) break;
      bytes += count;
    }
    if (bytes > MAX_BYTES) throw new Error(`${label} exceeds 256 KiB`);
    try {
      return JSON.parse(utf8.decode(data.subarray(0, bytes)));
    } catch {
      throw new Error(`${label} must contain valid UTF-8 JSON`);
    }
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code)
      throw new Error(`Unable to read ${label.toLowerCase()}: ${error.code}`, {
        cause: error,
      });
    throw error;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}
