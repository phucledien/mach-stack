import type { Graph } from "./architecture-types.ts";
import { formatGraphCore } from "./graph.ts";
export function formatGraph(graph: Graph, format: string) {
  return formatGraphCore(graph, format, (text) => Buffer.from(text));
}
