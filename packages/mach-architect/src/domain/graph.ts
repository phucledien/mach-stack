import type { Graph } from "./architecture-types.ts";
export type Utf8 = (text: string) => Iterable<number>;

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// Keep renderer syntax out of Mermaid labels. Encode other characters as
// UTF-8 percent escapes, including literal "%" so labels stay reversible.
const mermaidLabel = (file: string, utf8: Utf8) =>
  file.replace(/[^A-Za-z0-9._/ -]/gu, (char) =>
    Array.from(
      utf8(char),
      (byte) => "%" + byte.toString(16).toUpperCase().padStart(2, "0"),
    ).join(""),
  );

// Graphviz interprets backslash sequences in label attributes. Escape
// backslashes and quotes and show control characters as literal escapes.
const dotLabel = (file: string) =>
  JSON.stringify(
    file.replace(
      /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,
      (char) => "\\u{" + (char.codePointAt(0) ?? 0).toString(16) + "}",
    ),
  );

export function formatGraphCore({ files, edges }: Graph, format: string, utf8: Utf8): string {
  const nodes = [...files].sort(compare);
  const orderedEdges = [...edges].sort(
    (a, b) => compare(a.from, b.from) || compare(a.to, b.to),
  );
  if (format === "json")
    return JSON.stringify({ files: nodes, edges: orderedEdges }, null, 2);

  const ids = new Map(nodes.map((file, index) => [file, `n${index}`]));
  if (format === "mermaid") {
    return [
      "flowchart LR",
      ...nodes.map((file) => `  ${ids.get(file)}["${mermaidLabel(file, utf8)}"]`),
      ...orderedEdges.map(
        ({ from, to }) => `  ${ids.get(from)} --> ${ids.get(to)}`,
      ),
    ].join("\n");
  }
  if (format === "dot") {
    return [
      "digraph Mach {",
      "  rankdir=LR;",
      ...nodes.map((file) => `  ${ids.get(file)} [label=${dotLabel(file)}];`),
      ...orderedEdges.map(
        ({ from, to }) => `  ${ids.get(from)} -> ${ids.get(to)};`,
      ),
      "}",
    ].join("\n");
  }
  throw new Error(`Unsupported graph format: ${format}`);
}
