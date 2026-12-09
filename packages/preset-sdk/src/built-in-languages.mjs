import * as go from "../../../languages/go/adapter/create.mjs";
import goManifest from "../../../languages/go/adapter/manifest.json" with { type: "json" };
import * as typescript from "../../../languages/typescript/adapter/create.mjs";
import tsManifest from "../../../languages/typescript/adapter/manifest.json" with { type: "json" };
import { createLanguageRegistry } from "./language-registry.mjs";

// The only built-in planner catalog. Adding a reviewed implementation changes
// this composition root, not the registry or generator algorithms.
export const builtInLanguages = createLanguageRegistry([
  { id: "typescript", manifest: tsManifest, planner: typescript },
  { id: "go", manifest: goManifest, planner: go },
], "typescript");
