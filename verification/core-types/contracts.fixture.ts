import type { GenerationIO } from "../../packages/create-mach/src/generation-core.ts";
import type { Gate, GateManifest } from "../../packages/mach-verify/src/gate-manifest.ts";
import type { SpecResult } from "../../packages/mach-spec/src/spec-types.ts";

export function typeFixture(result: SpecResult, fs: GenerationIO): void {
  // @ts-expect-error gate argv cannot be empty
  const gate: Gate = { id: "build", argv: [], cwd: ".", timeoutMs: 10 };
  // @ts-expect-error schema version is literal
  const manifest: GateManifest = { version: 2, gates: [] };
  if (result.status === "valid") {
    // @ts-expect-error valid result has no diagnostics
    void result.diagnostics;
  } else {
    // @ts-expect-error invalid result has no specId
    void result.specId;
  }
  // @ts-expect-error file contents must be text
  fs.writeExclusive("x", 123);
  void [gate, manifest];
}
