import type { RequiredVerificationPlan } from "@mach-stack/preset-sdk";

export function requiredPlanFixture(plan: RequiredVerificationPlan): void {
  // @ts-expect-error cannot replace required manifest
  plan.manifest = { version: 1, gates: [] };
  // @ts-expect-error cannot remove required gates
  plan.manifest.gates.pop();
  const gate = plan.manifest.gates[0];
  if (gate) {
    // @ts-expect-error cannot replace command
    gate.argv = ["sh"];
    // @ts-expect-error cannot change root
    gate.cwd = "../";
    // @ts-expect-error cannot change deadline
    gate.timeoutMs = 1;
  }
}
