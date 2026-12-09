export type RequirementDocument = Readonly<{ version: 1; id: string; entries: readonly Readonly<{ id: string; statement: string }>[] }>;
export type RequirementMapping = Readonly<{ version: 1; specId: string; links: readonly Readonly<{ entryId: string; testId: string; gateId: string }>[] }>;
export type CatalogTest = Readonly<{ id: string; gateId: string; file: string; title: string }>;
export type TestCatalog = Readonly<{ version: 1; tests: readonly CatalogTest[] }>;
export type SpecDiagnostic = Readonly<{ code: string; path: string; message?: string; rule?: string }>;
export type InvalidSpec = Readonly<{ version: 1; status: "invalid"; diagnostics: readonly SpecDiagnostic[] }>;
export type ValidSpec = Readonly<{ version: 1; status: "valid"; specId: string; requirementCount: number; invariantCount: number; linkCount?: number }>;
export type SpecResult = ValidSpec | InvalidSpec;
