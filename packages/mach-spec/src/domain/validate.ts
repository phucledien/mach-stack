import { Ajv } from "ajv";
import schema from "../../schema/requirements-v1.json" with { type: "json" };
import type { RequirementDocument, SpecDiagnostic, InvalidSpec, SpecResult } from "./spec-types.ts";

const validateSchema = new Ajv({ strict: true, ownProperties: true }).compile<RequirementDocument>(
  schema,
);

export function invalid(diagnostics: readonly SpecDiagnostic[]): InvalidSpec {
  return { version: 1, status: "invalid", diagnostics };
}

export function validateRequirementDocument(document: unknown): SpecResult {
  if (!validateSchema(document)) {
    const error = validateSchema.errors?.[0];
    if (!error) throw new Error("Missing schema diagnostic");
    return invalid([
      {
        code: "SPEC-001",
        path: error.instancePath,
        rule: error.keyword,
        ...(error.message === undefined ? {} : { message: error.message }),
      },
    ]);
  }

  const seen = new Map<string, number>();
  const duplicates: SpecDiagnostic[] = [];
  let requirements = 0;
  for (const [index, { id }] of document.entries.entries()) {
    if (seen.has(id)) {
      duplicates.push({
        code: "SPEC-002",
        path: `/entries/${index}/id`,
        message: `Duplicate ID ${id}; first declared at /entries/${seen.get(id)}/id`,
      });
    } else {
      seen.set(id, index);
    }
    if (id.startsWith("REQ-")) requirements++;
  }
  if (duplicates.length) return invalid(duplicates);
  return {
    version: 1,
    status: "valid",
    specId: document.id,
    requirementCount: requirements,
    invariantCount: document.entries.length - requirements,
  };
}

export function isRequirementDocument(value: unknown): value is RequirementDocument {
  return validateSchema(value);
}
