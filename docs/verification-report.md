# Local verification report

Verified during starter creation using Node.js 22.16.0 and the available TypeScript 5.8.3 installation.

- `npm run verify`: PASS — architecture check (19 TypeScript files), compilation, six tests (including 512 generated cases within one test).
- `npm run demo`: PASS — order placement, cancellation and outbox output.
- Negative architecture control: injected an illegal domain-to-platform import; the checker rejected it. Probe removed and full suite rerun successfully.

The environment used its preinstalled TypeScript compiler via a temporary local symlink, not a clean registry installation. No lockfile is supplied; generate and commit one after `npm install` on your machine, then use `npm ci` in CI. GitHub Actions has not yet run. No database, production infrastructure, or remote repository was provisioned.

## Bun/TypeScript 7 migration — candidate, 2026-12-08

The results above apply only to the historical TS5 starter. No new pass is claimed. The editing environment has neither Bun nor registry access; the candidate was tested remotely instead.

GitHub Actions [run 48083877279](https://github.com/phucledien/mach-stack/actions/runs/48083877279) on `db2ebef`: architecture checked 19 TS files; focused Biome lint passed with a configuration deprecation advisory; Bun typecheck passed (144.30 ms); transpilation reported 1 ms; Bun tests 6/6 (33 ms); Node tests 6/6 (95.96 ms); both demos passed. The only failed gate was the deliberately required committed lockfile.

The actual generated lockfile was recovered from [run 48084107986](https://github.com/phucledien/mach-stack/actions/runs/48084107986) and committed. Subsequent CI uses frozen installation exclusively and also checks the standalone TS7 compiler. The new candidate requires its own successful CI evidence. These timings are single-run observations, not a controlled benchmark.

## Merged toolchain baseline

[Run 48086024420](https://github.com/phucledien/mach-stack/actions/runs/48086024420) on merged commit `caa433b` completed successfully. The frozen install, standalone compiler check, existing gates and demos passed on Node 22. The follow-up fixtures and benchmark are not yet verified here.

## v0.1 stabilization candidate

[Verify run 48086505512](https://github.com/phucledien/mach-stack/actions/runs/48086505512) on `f209cb4` passed both Node 22 and Node 24 jobs, including frozen install, standalone TS7 check, architecture fixtures, lint, Bun and Node application tests and both demos. Node 22 logs show 19/19 architecture fixtures, 6/6 Bun tests and 6/6 Node tests, with no Biome configuration deprecation advisory. [Benchmark run 48086505763](https://github.com/phucledien/mach-stack/actions/runs/48086505763) completed all 42 measured commands; see [results and limitations](benchmarks/toolchain.md). This evidence is for the tested revision; documentation and workflow-trigger changes require their own CI checks before merge.
