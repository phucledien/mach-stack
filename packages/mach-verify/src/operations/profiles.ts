import { normalizeManifest } from "../domain/gate-manifest.ts";
import type { Digest, ProfileName, ProfileSelection, VerificationPlan } from "../ports/verification.ts";

const PROFILES: readonly ProfileName[] = ["minimal", "standard", "strict"];
const ID = /^[a-z][a-z0-9-]{0,63}$/;

function isProfile(name: string): name is ProfileName {
  return PROFILES.some((profile) => profile === name);
}

function hasFields(value: unknown, expected: readonly string[]): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === expected.length &&
    expected.every((key) => Object.hasOwn(value, key))
  );
}

export function planForCore(manifest: unknown, selection: ProfileSelection | undefined, digest: Digest): VerificationPlan {
  const normalized = normalizeManifest(manifest);
  if (selection === undefined) return { manifest: normalized };

  const { name, requirements } = selection;
  if (!isProfile(name)) throw new Error("Unknown Mach Verify profile");
  if (
    !hasFields(requirements, ["version", "common", "profiles"]) ||
    requirements.version !== 1 ||
    !hasFields(requirements.profiles, PROFILES)
  ) {
    throw new Error(
      "Invalid profile requirements: expected version 1, common and minimal/standard/strict",
    );
  }

  const profiles = requirements.profiles;
  const groups: unknown[] = [requirements.common, ...PROFILES.map((profile) => profiles[profile])];
  const all = new Set<string>();
  const sorted = groups.map((group, i) => {
    if (!Array.isArray(group) || (i !== 1 && group.length === 0)) {
      throw new Error(
        "Profile requirements must be arrays; common, standard and strict cannot be empty",
      );
    }
    const ids: string[] = [];
    for (const id of group as unknown[]) {
      if (typeof id !== "string" || !ID.test(id) || all.has(id)) {
        throw new Error(
          "Profile requirements must contain unique valid gate IDs across all groups",
        );
      }
      all.add(id);
      ids.push(id);
    }
    if (all.size > 64)
      throw new Error("Profile requirements cannot name more than 64 gates");
    return ids.sort();
  });

  const required = new Set(sorted.slice(0, PROFILES.indexOf(name) + 2).flat());
  const gates = normalized.gates.filter(({ id }) => required.has(id));
  const present = new Set(gates.map(({ id }) => id));
  const missing = [...required].filter((id) => !present.has(id)).sort();
  if (missing.length)
    throw new Error(
      `Profile ${name} missing required gates: ${missing.join(", ")}`,
    );

  const policyDigest = digest({ version: 1, groups: sorted });
  return { manifest: { version: 1, gates }, profile: { name, policyDigest } };
}
