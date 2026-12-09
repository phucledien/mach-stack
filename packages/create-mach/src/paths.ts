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
