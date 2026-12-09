import { readFileSync } from "node:fs";
import Ajv from "ajv";
import { normalizeManifest } from "../../mach-verify/src/runner.mjs";
import { validateRequirementDocument } from "./validate.mjs";

const ajv = new Ajv({ strict: true, ownProperties: true });
const schema = (file) =>
  ajv.compile(
    JSON.parse(
      readFileSync(new URL(`../schema/${file}`, import.meta.url), "utf8"),
    ),
  );
const checkMapping = schema("mappings-v1.json");
const checkCatalog = schema("test-catalog-v1.json");
const invalid = (diagnostics) => ({
  version: 1,
  status: "invalid",
  diagnostics,
});
const issue = (code, path, message) => ({ code, path, message });

function shapeIssue(check, value, path) {
  if (check(value)) return null;
  const problem = check.errors[0];
  return issue("SPEC-003", path + problem.instancePath, problem.message);
}

export function validateMappings(
  spec,
  mapping,
  catalog,
  manifest,
  { complete = false } = {},
) {
  const source = validateRequirementDocument(spec);
  if (source.status !== "valid") return source;
  const shapes = [
    shapeIssue(checkMapping, mapping, "/mapping"),
    shapeIssue(checkCatalog, catalog, "/catalog"),
  ].filter(Boolean);
  let knownGates;
  try {
    knownGates = new Set(normalizeManifest(manifest).gates.map(({ id }) => id));
  } catch (error) {
    shapes.push(issue("SPEC-003", "/gates", error.message));
  }
  if (shapes.length) return invalid(shapes);

  const diagnostics = [];
  if (mapping.specId !== spec.id) {
    return invalid([
      issue("SPEC-004", "/mapping/specId", `Expected spec ID ${spec.id}`),
    ]);
  }
  const tests = new Map();
  for (const [i, test] of catalog.tests.entries()) {
    const root = `/catalog/tests/${i}`;
    if (tests.has(test.id)) {
      diagnostics.push(
        issue("SPEC-005", `${root}/id`, `Duplicate test ID ${test.id}`),
      );
    } else {
      tests.set(test.id, test);
    }
    if (!knownGates.has(test.gateId)) {
      diagnostics.push(
        issue(
          "SPEC-004",
          `${root}/gateId`,
          `Unknown Verify gate ${test.gateId}`,
        ),
      );
    }
  }
  if (diagnostics.length) return invalid(diagnostics);

  const entries = new Set(spec.entries.map(({ id }) => id));
  const linked = new Set();
  const seenLinks = new Set();
  for (const [i, { entryId, testId, gateId }] of mapping.links.entries()) {
    const root = `/mapping/links/${i}`;
    const key = `${entryId}:${testId}:${gateId}`;
    const priorCount = diagnostics.length;
    if (seenLinks.has(key)) {
      diagnostics.push(
        issue("SPEC-005", root, "Duplicate requirement-to-check link"),
      );
    }
    seenLinks.add(key);
    if (!entries.has(entryId)) {
      diagnostics.push(
        issue(
          "SPEC-004",
          `${root}/entryId`,
          `Unknown entry ${spec.id}:${entryId}`,
        ),
      );
    }
    const test = tests.get(testId);
    if (!test) {
      diagnostics.push(
        issue("SPEC-004", `${root}/testId`, `Unknown test ${testId}`),
      );
    }
    if (!knownGates.has(gateId)) {
      diagnostics.push(
        issue("SPEC-004", `${root}/gateId`, `Unknown Verify gate ${gateId}`),
      );
    } else if (test && test.gateId !== gateId) {
      diagnostics.push(
        issue(
          "SPEC-004",
          `${root}/gateId`,
          `Test ${testId} belongs to gate ${test.gateId}`,
        ),
      );
    }
    if (diagnostics.length === priorCount) linked.add(entryId);
  }
  if (complete) {
    for (const [i, { id }] of spec.entries.entries()) {
      if (!linked.has(id)) {
        diagnostics.push(
          issue(
            "SPEC-006",
            `/spec/entries/${i}/id`,
            `Missing check link for ${spec.id}:${id}`,
          ),
        );
      }
    }
  }
  if (diagnostics.length) return invalid(diagnostics);
  return { ...source, linkCount: mapping.links.length };
}
