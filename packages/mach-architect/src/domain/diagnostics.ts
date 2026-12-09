const dependency = "docs/architecture.md#dependency-direction";
const purity = "docs/architecture.md#functional-core-and-imperative-shell";
const inventory = "specs/architect-core.md#scan-scope";

const explanations = new Map<string, readonly [string, string, string]>([
  [
    "ARCH-000",
    [
      "No TypeScript sources found",
      inventory,
      "Point --root at a directory containing .ts source files.",
    ],
  ],
  [
    "ARCH-001",
    [
      "Forbidden dependency",
      dependency,
      "Use a public entrypoint or move composition outward. With --policy, check the declared dependency directions; keep exceptions explicit.",
    ],
  ],
  [
    "ARCH-002",
    [
      "External or alias import not allowed",
      inventory,
      "For a local alias, pass its --tsconfig and keep the target inside --root. Third-party imports outside the scanned inventory are not allowed by this checker.",
    ],
  ],
  [
    "ARCH-003",
    [
      "Import could not be resolved inside the source root",
      inventory,
      "Check the path and extension, pass --tsconfig for compiler resolution if needed, and verify the target is a scanned .ts file.",
    ],
  ],
  [
    "ARCH-004",
    [
      "Unsupported import form",
      inventory,
      "Use a static import/export or a literal import specifier instead of a computed import or import equals.",
    ],
  ],
  [
    "ARCH-005",
    [
      "Possible side effect in a pure layer",
      purity,
      "Move I/O to the shell and inject the data, timestamp or randomness as an explicit input. This is a heuristic, not a purity proof.",
    ],
  ],
  [
    "ARCH-006",
    [
      "Dependency cycle",
      dependency,
      "Break an edge by extracting a shared contract or moving orchestration into an outer layer. Type-only edges also count.",
    ],
  ],
  [
    "ARCH-007",
    [
      "File does not belong to a configured layer",
      "specs/architect-core.md#declarative-layer-policy",
      "Assign the file's directory to exactly one layer in the explicit policy, or move the file into a configured layer.",
    ],
  ],
  [
    "ARCH-008",
    [
      "Reviewed architecture debt is no longer present",
      "specs/architect-core.md#reviewed-debt-baseline",
      "Reduce or remove the stale baseline count and review that diff separately from adding exceptions.",
    ],
  ],
]);

export function explainDiagnostic(code: string) {
  const entry = explanations.get(code);
  if (!entry) return undefined;
  const [title, policy, hint] = entry;
  return { code, title, policy, hint };
}
