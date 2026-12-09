import type { EvidenceKind, FileEvidence } from "../ports/verification.ts";

const MAX_FILES = 16;
const MAX_TOTAL_BYTES = 128 * 1024 * 1024;
const SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}(?![\s\S])/;
const DEVICE = /^(?:aux|con|nul|prn|com[0-9]|lpt[0-9])(?:\.|$)/i;

export function normalizeEvidencePaths(paths: unknown, kind: EvidenceKind): string[] | undefined {
  if (paths === undefined) return undefined;
  if (!Array.isArray(paths) || paths.length === 0 || paths.length > MAX_FILES) {
    throw new Error(`Expected 1–${MAX_FILES} explicit ${kind} paths`);
  }
  const known = new Set<string>();
  const normalized: string[] = [];
  for (const file of paths as unknown[]) {
    if (
      typeof file !== "string" ||
      file.length > 240 ||
      !file
        .split("/")
        .every(
          (part) =>
            SEGMENT.test(part) && !part.endsWith(".") && !DEVICE.test(part),
        )
    ) {
      throw new Error(`Expected a portable project-relative ${kind} file path`);
    }
    const key = file.toLowerCase();
    if (known.has(key)) throw new Error(`Duplicate ${kind} path: ${file}`);
    known.add(key);
    normalized.push(file);
  }
  return normalized.sort();
}


export type CaptureOne = (root: string, file: string, remaining: number, kind: EvidenceKind) => FileEvidence;
export function captureFileEvidenceCore(root: string, paths: unknown, kind: EvidenceKind, captureOne: CaptureOne): FileEvidence[] {
  let remaining = MAX_TOTAL_BYTES;
  const normalized = normalizeEvidencePaths(paths ?? [], kind);
  if (!normalized) throw new Error("Expected evidence paths");
  return normalized.map((file) => {
    const evidence = captureOne(root, file, remaining, kind);
    remaining -= evidence.bytes;
    return evidence;
  });
}
