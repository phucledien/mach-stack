// P4a: pure authorization over independently observed committed changes.
// Inputs are JSON data, not executable capability modules.
type Rule = { path: string; kind: "file" | "tree"; owner: string };
type Policy = { version: 1; project: string; revision: string; rules: Rule[] };
type Change = { path: string; before: string; after: string; beforeMode: string; afterMode: string };
export type ProtectedChange = Readonly<Change & { owners: readonly string[] }>;
export type OwnershipDecision = Readonly<{
  version: 1;
  project: string;
  policyRevision: string;
  base: string;
  head: string;
  status: "authorized" | "denied";
  changes: readonly ProtectedChange[];
  missingOwners: readonly string[];
}>;

const MAX_CHANGES = 2048;
const MAX_RULES = 256;
const MAX_DIFF = 1024 * 1024;
const objectId = /^(?:[0-9a-f]{40}|[0-9a-f]{64})(?![\s\S])/;
const identity = /^[a-z0-9][a-z0-9-]{0,63}(?:\/[a-z0-9][a-z0-9-]{0,63})?(?![\s\S])/;

function fields(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
function id(value: unknown): value is string {
  return typeof value === "string" && identity.test(value);
}
function oid(value: unknown): value is string {
  return typeof value === "string" && objectId.test(value) && /[1-9a-f]/.test(value);
}
export function portable(value: unknown): value is string {
  return typeof value === "string" && value.length <= 240 && value.split("/").every((part) =>
    /^[A-Za-z0-9_.-]+(?![\s\S])/.test(part) &&
    part !== "." && part !== ".." && !part.endsWith(".") &&
    part.toLowerCase() !== ".git" &&
    !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)
  );
}
function policyOf(value: unknown): Policy {
  if (!fields(value, ["version", "project", "revision", "rules"]) || value.version !== 1 ||
      !id(value.project) || !oid(value.revision) || !Array.isArray(value.rules) ||
      value.rules.length < 1 || value.rules.length > MAX_RULES) {
    throw new Error("Invalid trusted ownership policy");
  }
  const seen = new Set<string>();
  const rules: Rule[] = [];
  const entries: unknown[] = value.rules;
  for (const rule of entries) {
    if (!fields(rule, ["path", "kind", "owner"]) || !portable(rule.path) ||
        (rule.kind !== "file" && rule.kind !== "tree") || !id(rule.owner)) {
      throw new Error("Invalid ownership rule");
    }
    const key = [rule.path.toLowerCase(), rule.kind, rule.owner].join(":");
    if (seen.has(key)) throw new Error("Duplicate ownership rule");
    seen.add(key);
    rules.push({ path: rule.path.toLowerCase(), kind: rule.kind, owner: rule.owner });
  }
  return { version: 1, project: value.project, revision: value.revision, rules };
}

function parseDiff(raw: unknown, width: number): Change[] {
  if (typeof raw !== "string" || raw.length > MAX_DIFF) throw new Error("Invalid or oversized Git diff");
  if (raw === "") return [];
  if (!raw.endsWith("\0")) throw new Error("Incomplete Git diff");
  const records = raw.slice(0, -1).split("\0");
  if (records.length % 2 || records.length / 2 > MAX_CHANGES) throw new Error("Invalid Git diff record count");
  const seen = new Set<string>();
  const changes: Change[] = [];
  const headerPattern = /^:(000000|100644|100755) (000000|100644|100755) ([0-9a-f]+) ([0-9a-f]+) ([AMD])(?![\s\S])/;
  for (let i = 0; i < records.length; i += 2) {
    const header = records[i];
    const path = records[i + 1];
    const match = header === undefined ? null : headerPattern.exec(header);
    if (!match || !portable(path)) throw new Error("Unsafe path, Git entry type or change");
    const [, beforeMode, afterMode, before, after, kind] = match;
    if (!beforeMode || !afterMode || !before || !after || before.length !== width || after.length !== width) {
      throw new Error("Invalid Git object identity");
    }
    const zero = "0".repeat(width);
    const oldMissing = beforeMode === "000000";
    const newMissing = afterMode === "000000";
    if (oldMissing !== (before === zero) || newMissing !== (after === zero) ||
        (oldMissing && newMissing) ||
        kind !== (oldMissing ? "A" : newMissing ? "D" : "M") ||
        (before === after && beforeMode === afterMode)) {
      throw new Error("Inconsistent Git change");
    }
    const key = path.toLowerCase();
    if (seen.has(key)) throw new Error("Duplicate or case-aliased changed path");
    seen.add(key);
    changes.push({ path, before, after, beforeMode, afterMode });
  }
  return changes.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
function matches(path: string, rule: Rule): boolean {
  const key = path.toLowerCase();
  // An ancestor entry can shadow a protected path even when it does not exist yet.
  return key === rule.path || rule.path.startsWith(key + "/") ||
    (rule.kind === "tree" && key.startsWith(rule.path + "/"));
}

/**
 * The caller MUST independently supply policy, approval records and complete
 * committed Git diff. Candidate-written records are not authorization.
 * This function never reads the candidate manifest or selects fewer gates.
 */
export function authorizeProtectedChanges(policyInput: unknown, base: unknown, head: unknown,
    rawDiff: unknown, approvalsInput: unknown): OwnershipDecision {
  const policy = policyOf(policyInput);
  if (!oid(base) || !oid(head) || base.length !== head.length) throw new Error("Expected pinned Git commits");
  const observed = parseDiff(rawDiff, base.length);
  if (base === head && observed.length) throw new Error("Unexpected same-revision change");
  const expected = new Map<string, string[]>();
  const changes = observed.map((change) => {
    const owners = [...new Set(policy.rules.filter((rule) => matches(change.path, rule)).map((rule) => rule.owner))].sort();
    for (const owner of owners) {
      const paths = expected.get(owner) ?? [];
      paths.push(change.path);
      expected.set(owner, paths);
    }
    return Object.freeze({ ...change, owners: Object.freeze(owners) });
  });
  if (!Array.isArray(approvalsInput) || approvalsInput.length > MAX_RULES) {
    throw new Error("Invalid independent approvals");
  }
  const approvals: unknown[] = approvalsInput;
  const approved = new Set<string>();
  for (const approval of approvals) {
    if (!fields(approval, ["version", "project", "policyRevision", "base", "head", "owner", "paths"]) ||
        approval.version !== 1 || approval.project !== policy.project || approval.policyRevision !== policy.revision ||
        approval.base !== base || approval.head !== head || !id(approval.owner) || approved.has(approval.owner) ||
        !Array.isArray(approval.paths) || approval.paths.length > MAX_CHANGES) {
      throw new Error("Invalid, stale or duplicate owner approval");
    }
    const required = expected.get(approval.owner);
    const paths: unknown[] = approval.paths;
    if (!required || paths.length !== required.length || paths.some((path) => !portable(path))) {
      throw new Error("Approval must cover exactly the owner's changed paths");
    }
    const sorted = paths.filter(portable).sort();
    if (sorted.some((path, index) => path !== required[index])) {
      throw new Error("Approval must cover exactly the owner's changed paths");
    }
    approved.add(approval.owner);
  }
  const missingOwners = [...expected.keys()].filter((owner) => !approved.has(owner)).sort();
  return Object.freeze({
    version: 1, project: policy.project, policyRevision: policy.revision, base, head,
    status: missingOwners.length ? "denied" : "authorized",
    changes: Object.freeze(changes), missingOwners: Object.freeze(missingOwners),
  });
}
