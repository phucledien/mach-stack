import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { localScopePlan } from "./node-local-scope.ts";
import { planFor } from "./node-profiles.ts";
import {
  checkReceipt,
  checkReceiptWithTools,
  issueReceipt,
} from "./node-receipt.ts";
import { runGates } from "./node-runner.ts";

import type { ProfileEvidence, RunOptions, RunReport } from "./verify-types.ts";
import type { Receipt, VerifiedReceipt } from "./receipt.ts";
import type { ScopePlan } from "./local-scope.ts";

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, "utf8"));

async function withCancellation<T>(run: (options: RunOptions) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  process.on("SIGINT", cancel);
  process.on("SIGTERM", cancel);
  try {
    return await run({ signal: controller.signal });
  } finally {
    process.off("SIGINT", cancel);
    process.off("SIGTERM", cancel);
  }
}

try {
  const { values } = parseArgs({
    options: {
      root: { type: "string" },
      "local-scope": { type: "string" },
      "local-base": { type: "string" },
      gates: { type: "string" },
      "expected-head": { type: "string" },
      "check-receipt": { type: "string" },
      artifact: { type: "string", multiple: true },
      input: { type: "string", multiple: true },
      tools: { type: "string" },
      profile: { type: "string" },
      requirements: { type: "string" },
    },
  });
  const head = values["expected-head"];
  const file = values["check-receipt"];
  const scopeConfig = values["local-scope"];
  const scopeBase = values["local-base"];
  if ((scopeConfig === undefined) !== (scopeBase === undefined)) {
    throw new Error("--local-scope and --local-base must be supplied together");
  }
  if (
    scopeConfig !== undefined &&
    [
      head,
      file,
      values.artifact,
      values.input,
      values.tools,
      values.profile,
      values.requirements,
    ].some((value) => value !== undefined)
  ) {
    throw new Error(
      "Local scope cannot be combined with receipt, evidence or profile options",
    );
  }
  if (!values.root || !values.gates || (file !== undefined && !head)) {
    throw new Error(
      "Expected --root and --gates; --check-receipt also requires --expected-head",
    );
  }
  if ((values.requirements === undefined) !== (values.profile === undefined)) {
    throw new Error("--profile and --requirements must be supplied together");
  }
  if (values.artifact !== undefined && !head) {
    throw new Error("--artifact requires --expected-head");
  }
  if (values.input !== undefined && !head) {
    throw new Error("--input requires --expected-head");
  }
  if (values.tools !== undefined && !head) {
    throw new Error("--tools requires --expected-head");
  }
  const root = values.root;
  const evidence = {
    artifacts: values.artifact,
    inputs: values.input,
    tools: values.tools === undefined ? undefined : readJson(values.tools),
  };
  const manifest = readJson(values.gates);
  const selection =
    values.profile === undefined || values.requirements === undefined
      ? undefined
      : {
          name: values.profile,
          requirements: readJson(values.requirements),
        };
  let result: Receipt | VerifiedReceipt | (RunReport & { scope?: ScopePlan["scope"]; profile?: ProfileEvidence });
  if (scopeConfig !== undefined) {
    const { manifest: scoped, scope } = localScopePlan(
      root,
      manifest,
      scopeBase,
      readJson(scopeConfig),
    );
    result = await withCancellation((options) =>
      runGates(root, scoped, options),
    );
    result.scope = scope;
  } else if (file !== undefined) {
    const receipt = readJson(file);
    if (!head) throw new Error("--check-receipt requires --expected-head");
    const args = [root, manifest, head, receipt, selection] as const;
    result =
      values.tools === undefined
        ? checkReceipt(...args, evidence)
        : await withCancellation((options) =>
            checkReceiptWithTools(...args, { ...options, ...evidence }),
          );
  } else if (head !== undefined) {
    result = await withCancellation((options) =>
      issueReceipt(root, manifest, head, selection, {
        ...options,
        ...evidence,
      }),
    );
  } else {
    const plan = planFor(manifest, selection);
    result = await withCancellation((options) =>
      runGates(root, plan.manifest, options),
    );
    if (plan.profile) result.profile = plan.profile;
  }
  console.log(JSON.stringify(result, null, 2));
  if (("report" in result ? result.report : result).status === "failed") process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error(
    "Usage: node packages/mach-verify/src/cli.mjs --root <dir> --gates <json> [--profile <minimal|standard|strict> --requirements <json>] [--expected-head <commit> [--check-receipt <json>] [--artifact <file> ...] [--input <file> ...] [--tools <json>]] [--local-scope <json> --local-base <commit>]",
  );
  process.exitCode = 2;
}
