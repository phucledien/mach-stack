import type { Node } from "@typescript/typescript6";
import { observeTypeScript } from "../../languages/typescript/adapter/architect.ts";
import { checkGoArchitecture } from "../../languages/go/adapter/architect.ts";
import { checkArchitecture } from "../../packages/mach-architect/src/adapters/node/check.ts";
import { finding } from "../../packages/mach-architect/src/index.ts";

export function nativeArchitectureTypeFixture(node: Node): void {
  // @ts-expect-error the source root is a string, not an AST node
  observeTypeScript(node, undefined, () => false, finding);
  // @ts-expect-error policy paths must be strings
  checkGoArchitecture(".", 12);
  // @ts-expect-error check options are typed
  checkArchitecture(".", { collectDebt: "yes" });
}
