# Mach Verify: changed-scope local feedback

VERIFY-009: Use `--local-scope <config>` and `--local-base <full-commit-id>`
together, at the Git worktree root. The trusted version-1 config has 1–64
`rules`, each with a portable root-relative `path` and nonempty `gates` IDs
from the active command manifest. A trailing slash means any descendant;
otherwise the selector is a literal file. Matching is case-sensitive. All
matched gate IDs are unioned and execute in manifest order.

The change set covers base-to-HEAD, staged and unstaged changes, plus
nonignored untracked files. A rename is counted as two paths. If no files
changed, a file has no rule, or the selection cannot be made confidently
(e.g. hidden index flags, unsupported modes, or a case collision), the full
gate plan runs. Git command failures, missing base commits and invalid
configurations fail before running. The JSON report labels this mode
`scope.kind: "local-only"` and distinguishes mapped checks from full fallback.
No local-scope invocation can issue or validate a receipt or combine with
profiles or receipt evidence options.

For example, on a branch based on `origin/main`:

```sh
base="$(git rev-parse origin/main)"
node packages/mach-verify/src/cli.mjs --root . \
  --gates verification/verify/profile-gates.json \
  --local-scope verification/verify/local-scope.json --local-base "$base"
```

The example maps TypeScript application source to typecheck and Go application
source to build, tests and architecture. Shared files (including root
lockfiles and CI configuration) are deliberately unmapped. These rules do
not analyze dependency reachability, ignored local files, test impact or
concurrent edits. The mapped check is for feedback, not proof other gates
are unnecessary. Use the regular full required CI checks and receipt workflow
for merge decisions; this feature does not change them.
