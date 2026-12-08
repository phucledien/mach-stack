# Local verification report

Verified during starter creation using Node.js 22.16.0 and the available TypeScript 5.8.3 installation.

- `npm run verify`: PASS — architecture check (19 TypeScript files), compilation, six tests (including 512 generated cases within one test).
- `npm run demo`: PASS — order placement, cancellation and outbox output.
- Negative architecture control: injected an illegal domain-to-platform import; the checker rejected it. Probe removed and full suite rerun successfully.

The environment used its preinstalled TypeScript compiler via a temporary local symlink, not a clean registry installation. No lockfile is supplied; generate and commit one after `npm install` on your machine, then use `npm ci` in CI. GitHub Actions has not yet run. No database, production infrastructure, or remote repository was provisioned.
