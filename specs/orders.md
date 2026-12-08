# Orders & checkout — v0.1

Scope: single-currency order placement and cancellation. No real payment, stock reservation, durable database or delivery worker.

| ID | Contract | Verification |
|---|---|---|
| REQ-01 | Positive integer quantity; exact USD minor-unit arithmetic | checkout acceptance tests |
| REQ-02 | Pending orders may cancel; cancelled orders cannot transition again | state machine tests; concurrent cancellation acceptance |
| REQ-03 | At most one placement succeeds per order ID | concurrent checkout acceptance |
| REQ-04 | State and one corresponding outbox event commit together on successful compare-and-swap; failed CAS changes neither | memory store contract; acceptance |
| INV-01 | Cancellation preserves order ID, total and creation time; cancellation time cannot precede creation | generated-case tests |

The [Mach Spec JSON example](orders.requirements.json) mirrors the IDs and contract statements in the table.

Invalid quantities throw a RangeError before writing. Duplicate placement returns ALREADY_EXISTS. Cancellation of absent orders returns NOT_FOUND, a cancelled order returns ALREADY_CANCELLED; concurrent losers may receive CONFLICT. The caller chooses retry behavior. The example only promises single-process memory semantics; durable implementations must satisfy the same contract under real concurrency and crash recovery.
