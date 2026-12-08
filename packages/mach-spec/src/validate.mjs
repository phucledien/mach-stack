import { readFileSync } from "node:fs";
import Ajv from "ajv";

const schema = JSON.parse(
  readFileSync(
    new URL("../schema/requirements-v1.json", import.meta.url),
    "utf8",
  ),
);
const validateSchema = new Ajv({ strict: true, ownProperties: true }).compile(
  schema,
);

function invalid(diagnostics) {
  return { version: 1, status: "invalid", diagnostics };
}

export function validateRequirementDocument(document) {
  if (!validateSchema(document)) {
    const error = validateSchema.errors[0];
    return invalid([
      {
        code: "SPEC-001",
        path: error.instancePath,
        rule: error.keyword,
        message: error.message,
      },
    ]);
  }

  const seen = new Map();
  const duplicates = [];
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
