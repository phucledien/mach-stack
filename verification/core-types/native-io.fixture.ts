import type { RunOptions } from "../../packages/mach-verify/src/verify-types.ts";
import { runGates } from "../../packages/mach-verify/src/node-runner.ts";
import { generateProject } from "../../packages/create-mach/src/generate.ts";
import { checkReceipt } from "../../packages/mach-verify/src/node-receipt.ts";

export function nativeTypeFixture(): void {
  const controller = new AbortController();
  const options: RunOptions = { signal: controller.signal };
  void options;
  // @ts-expect-error cancellation must support event subscription as well as state
  void runGates(".", {}, { signal: { aborted: false } });
  // @ts-expect-error project names must be strings
  void generateProject(".", 123, "backend");
  // @ts-expect-error expected Git head must be a string
  void checkReceipt(".", {}, 123, {});
}
