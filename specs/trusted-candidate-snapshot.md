# Trusted candidate snapshot (P4b1)

Status: verified and merged; see P4b1 evidence in ROADMAP.md. VERIFY-014a.
See [ADR 0005](../docs/adr/0005-trusted-candidate-snapshot.md) and
[VERIFY-013](protected-ownership.md).

The independently managed verifier must not checkout or import worker code
into its own runtime. This slice provides a dedicated data-only staging
boundary before execution isolation (P4b2).

The configured Node facade `stageProtectedCandidate(request)` requires
absolute trusted Git executable, independently managed full bare repository
(no worker configuration, alternates or promisor objects), private workspace
parent outside that repository, independently selected full base and head
commit IDs, ownership policy and approvals. The caller is responsible for
acquiring complete Git objects and authenticating authority; network
acquisition is not part of this API. The candidate must include the base
as an ancestor. A stale/divergent candidate must be updated and authorized
again. Linux/macOS implementation; actual CI covers Linux.

1. Use the supplied Git executable with explicit environment, literal argv,
   no shell, replacement objects, external diff, text conversion or network
   protocol. Require non-shallow bare repository and exact commit identities.
2. Observe complete committed diff and invoke the existing VERIFY-013 core
   against the independently supplied policy and approvals. Denied returns
   before workspace creation; invalid inputs throw.
3. Resolve the candidate's tree and enumerate all entries recursively from
   Git objects, including directories and unchanged entries. Reject unsafe
   names, duplicate/case-aliased paths, missing parent trees, symlinks,
   submodules and unsupported types. Never use checkout, archive (which
   could honor export-ignore), hooks, filters or a candidate working tree.
4. Stage exact blob bytes into a unique private directory; validate full
   Git blob identity (SHA-1 or SHA-256 matching repository object format).
   Use exclusive file creation and private modes (0600 or 0700 for Git
   executable files). No Git metadata or untracked files. On failure remove
   the partial workspace and throw. The caller owns successful workspace
   lifetime and must delete it safely after use.
5. Return denied or staged with P4a ownership decision, candidate tree
   identity, staged root, file count and bytes. This is not a verification
   receipt or approval to merge.

Bound inventory to 2 MiB and 4096 entries, individual blob to 8 MiB, total
blob bytes to 64 MiB, Git calls to 10 seconds each and staging to a 60-second
wall-clock budget (checked between operations). Invalid UTF-8 path inventory
fails closed; binary blobs remain exact. Filesystem errors are non-passing.
Bounds intentionally restrict MVP projects; widening them is reviewed work.

The repository, Git binary and workspace parent are trusted infrastructure,
not candidate-supplied data. The parent must be private and inaccessible to
workers, separate from verifier code, credentials and object storage.
Do not point this API at a worker-controlled repository or directory.
Git local repository configuration is trusted; this is not a hostile Git
object parser sandbox. No candidate processes run in this slice. Staged
files are writable by the trusted OS user and are not immutable storage;
P4b2 must enforce process isolation and mount/copy semantics, derive full
required gates independently, keep authority credentials inaccessible and
bind the actual execution to this snapshot. No existing local gate or
receipt semantics change. P5 capability data follows the same ownership
and tree boundary; acquisition and activation remain independently authorized.

Acceptance: real bare Git fixtures with exact binary bytes and executable
mode, candidate export-ignore ignored, no untracked data, unauthorized
changes before write, stale refs, non-bare/shallow repository rejection,
unchanged special entry rejection, path/parent collision controls and
oversized blob cleanup. Existing full CI remains required.
