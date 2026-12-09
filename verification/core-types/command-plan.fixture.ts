import type { NativeCommandPlan } from "@mach-stack/preset-sdk";

export function commandPlanFixture(plan: NativeCommandPlan): void {
  // @ts-expect-error cannot replace trusted argv
  plan.argv = ["sh"];
  // @ts-expect-error argv must have executable
  const empty: NativeCommandPlan = { ...plan, argv: [] };
  // @ts-expect-error shell execution is prohibited
  const shell: NativeCommandPlan = { ...plan, shell: true };
  // @ts-expect-error project root is the only supported cwd
  const outside: NativeCommandPlan = { ...plan, cwd: "../" };
  // @ts-expect-error prerequisite records are readonly
  if (plan.prerequisites[0]) plan.prerequisites[0].version = "0.0.0";
  void [empty, shell, outside];
}
