import type { LayerEvaluator } from "@mach-stack/architect/core";

export function composedPolicyTypeFixture(policy: LayerEvaluator): void {
  // @ts-expect-error policy requirements cannot be reassigned
  policy.requiredAnalyses = [];
  if (policy.requiredAnalyses) {
    // @ts-expect-error the required analysis set is read-only
    policy.requiredAnalyses.push("dependency-graph");
  }
}
