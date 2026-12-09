import { Ajv } from "ajv";
import type { ValidateFunction } from "ajv";
import mappingSchema from "../../schema/mappings-v1.json" with { type: "json" };
import catalogSchema from "../../schema/test-catalog-v1.json" with { type: "json" };
import { normalizeManifest } from "../../../mach-verify/src/index.ts";
import { invalid, isRequirementDocument, validateRequirementDocument } from "./validate.ts";
import type { CatalogTest, RequirementMapping, TestCatalog, SpecDiagnostic, SpecResult } from "./spec-types.ts";

const ajv = new Ajv({ strict: true, ownProperties: true });
const checkMapping = ajv.compile<RequirementMapping>(mappingSchema);
const checkCatalog = ajv.compile<TestCatalog>(catalogSchema);
function issue(code: string, path: string, message?: string): SpecDiagnostic {
  return { code, path, ...(message === undefined ? {} : { message }) };
}
function shapeIssue<T>(check: ValidateFunction<T>, path: string): SpecDiagnostic {
  const problem = check.errors?.[0];
  if (!problem) throw new Error("Missing schema diagnostic");
  return issue("SPEC-003", path + problem.instancePath, problem.message);
}

export function validateMappings(
  spec: unknown,
  mapping: unknown,
  catalog: unknown,
  manifest: unknown,
  { complete = false }: { complete?: boolean } = {},
): SpecResult {
  const source = validateRequirementDocument(spec);
  if (source.status !== "valid") return source;
  const shapes: SpecDiagnostic[] = [];
  const mappingValid = checkMapping(mapping);
  if (!mappingValid) shapes.push(shapeIssue(checkMapping, "/mapping"));
  const catalogValid = checkCatalog(catalog);
  if (!catalogValid) shapes.push(shapeIssue(checkCatalog, "/catalog"));
  let knownGates: Set<string> | undefined;
  try {
    knownGates = new Set(normalizeManifest(manifest).gates.map(({ id }) => id));
  } catch (error) {
    shapes.push(issue("SPEC-003", "/gates", error instanceof Error ? error.message : String(error)));
  }
  if (shapes.length) return invalid(shapes);
  if (!mappingValid || !catalogValid || !knownGates || !isRequirementDocument(spec))
    throw new Error("Validation state inconsistent");

  const diagnostics: SpecDiagnostic[] = [];
  if (mapping.specId !== spec.id) {
    return invalid([
      issue("SPEC-004", "/mapping/specId", `Expected spec ID ${spec.id}`),
    ]);
  }
  const tests = new Map<string, CatalogTest>();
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
  const linked = new Set<string>();
  const seenLinks = new Set<string>();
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
