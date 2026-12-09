// Pure validation facade; no file reads or command execution.
export { validateRequirementDocument } from "./domain/validate.ts";
export { validateMappings } from "./domain/mapping.ts";
export type { RequirementDocument, RequirementMapping, CatalogTest, TestCatalog, SpecDiagnostic, InvalidSpec, ValidSpec, SpecResult } from "./domain/spec-types.ts";
