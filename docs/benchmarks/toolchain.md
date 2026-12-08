# Toolchain comparison

Compare the exact original TS5 starter (`3029986`) with the merged Bun/TS7 starter (`caa433b`) on one Linux runner. This isolates the migration from later architecture fixture additions. The application source and existing six test assertions are unchanged. The old starter has no lockfile, but pins its sole dependency (TS 5.8.3); the new starter has a frozen lockfile and more tooling, so installation measures the complete differing dependency sets, not package-manager speed alone.

Run the Toolchain benchmark workflow, or use two **disposable** checkouts at these revisions with Node 22 and Bun 1.4.5 installed:

```sh
git worktree add --detach /tmp/mach-before 30299869cbf7c2dc717b4e7152c9bea206e17035
git worktree add --detach /tmp/mach-after caa433b3b733743decf274e29f4aafad60e44f61
node scripts/benchmark-toolchain.mjs /tmp/mach-before /tmp/mach-after benchmark-results.json
```

The script deletes node_modules and dist in the supplied checkouts. Do not use it on a working project. It checks command exit status and records raw subprocess wall time (including startup) with environment and commit metadata. Three fresh package-cache and three warm-cache installations per variant, then one unmeasured warm-up and five typecheck, clean output build and built-test samples per variant. Alternates variant order. Build includes required type checking in both variants. Tests execute the same six assertions against built output, without compiling again. Network/cache/runner variance remains; results describe the two whole toolchains, not isolated compiler performance or larger projects. Median and range are preferable to a single speedup; no extrapolation to agent throughput.

Results pending remote execution. Raw results are uploaded as a CI artifact and printed in the benchmark job logs.
