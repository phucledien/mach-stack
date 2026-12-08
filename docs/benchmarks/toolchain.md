# Toolchain comparison

Compare the exact original TS5 starter (`3029986`) with the merged Bun/TS7 starter (`caa433b`) on one Linux runner. This isolates the migration from later architecture fixture additions. The application source and existing six test assertions are unchanged. The old starter has no lockfile, but pins its sole dependency (TS 5.8.3); the new starter has a frozen lockfile and more tooling, so installation measures the complete differing dependency sets, not package-manager speed alone.

Run the Toolchain benchmark workflow, or use two **disposable** checkouts at these revisions with Node 22 and Bun 1.4.5 installed:

```sh
git worktree add --detach /tmp/mach-before 30299869cbf7c2dc717b4e7152c9bea206e17035
git worktree add --detach /tmp/mach-after caa433b3b733743decf274e29f4aafad60e44f61
node scripts/benchmark-toolchain.mjs /tmp/mach-before /tmp/mach-after benchmark-results.json
```

The script deletes node_modules and dist in the supplied checkouts. Do not use it on a working project. It checks command exit status and records raw subprocess wall time (including startup) with environment and commit metadata. Three fresh package-cache and three warm-cache installations per variant, then one unmeasured warm-up and five typecheck, clean output build and built-test samples per variant. Alternates variant order. Build includes required type checking in both variants. Tests execute the same six assertions against built output, without compiling again. Network/cache/runner variance remains; results describe the two whole toolchains, not isolated compiler performance or larger projects. Median and range are preferable to a single speedup; no extrapolation to agent throughput.

## Results — 2026-12-08

Source: [GitHub Actions run 48086505763](https://github.com/phucledien/mach-stack/actions/runs/48086505763), runner script at `f209cb4`. [Raw 42 samples and environment](toolchain-results-2026-12-08.json).

Linux x64, AMD EPYC 9V45, 4 logical CPUs, Node v22.23.5, npm 10.9.9, Bun 1.4.5.

| Stage | npm / TS5 / Node median (range), ms | Bun / TS7 median (range), ms | Old/new median ratio |
|---|---:|---:|---:|
| Cold-cache install | 835.19 (792.40–1140.88) | 373.44 (352.60–419.02) | 2.24× |
| Warm-cache install | 503.54 (499.96–528.60) | 13.85 (13.07–14.31) | 36.36× |
| Typecheck | 1034.28 (1014.60–1057.23) | 121.77 (119.26–125.36) | 8.49× |
| Clean build | 1070.37 (1059.07–1094.66) | 155.05 (136.45–160.62) | 6.90× |
| Built tests | 112.08 (106.86–119.33) | 32.60 (29.04–33.38) | 3.44× |

All sampled commands exited successfully. These are wall-time measurements on a tiny repository, on one hosted runner. Installs have different dependency sets and cold refers to the per-tool package cache, not the OS or registry CDN. This is not a general Bun-vs-Node or TS5-vs-TS7 benchmark, nor a measure of end-to-end agent productivity. The raw data are committed; the workflow also uploads a JSON artifact.
