import { formatGraphCore } from "./graph.ts";
export function formatGraph(graph, format) {
  return formatGraphCore(graph, format, (text) => Buffer.from(text));
}
