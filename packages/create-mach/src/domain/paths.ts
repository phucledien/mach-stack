const reserved = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;

export function segments(relative: unknown): string[] {
  if (typeof relative !== "string" || !relative || relative.length > 240) throw new Error("Invalid artifact path");
  const parts = relative.split("/");
  if (parts.some((part) => !/^[A-Za-z0-9_.-]+$/.test(part)
    || part === "." || part === ".." || part.endsWith(".") || reserved.test(part))) {
    throw new Error(`Invalid artifact path: ${relative}`);
  }
  return parts;
}

export function validatePaths(paths: readonly string[]): void {
  const names = new Map<string, { current: string; isFile: boolean }>();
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

