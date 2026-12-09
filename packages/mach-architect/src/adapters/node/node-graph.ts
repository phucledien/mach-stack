import type { Graph } from "../../domain/architecture-types.ts";
import { formatGraphCore } from "../../domain/graph.ts";
export function formatGraph(graph: Graph, format: string) {
  return formatGraphCore(graph, format, (text) => Buffer.from(text));
}
