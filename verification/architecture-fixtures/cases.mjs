// Each fixture is a complete source tree; paths are relative to its isolated root.
const pure = "export const value = 1;\n";
export const cases = [
  { name: "valid layered imports and re-exports", files: {
    "kernel/value.ts": pure,
    "platform/clock.ts": "import { value } from '../kernel/value.js'; export const clock = value;",
    "modules/orders/domain/value.ts": "import { value } from '../../../kernel/value.js'; export const order = value;",
    "modules/orders/index.ts": "export { order } from './domain/value.js';",
    "modules/orders/wiring.ts": "export const wire = 1;",
    "workflows/checkout/index.ts": "import { order } from '../../modules/orders/index.js'; export const result = order;",
    "app/main.ts": "import { wire } from '../modules/orders/wiring.js'; import { result } from '../workflows/checkout/index.js';"
  }},
  { name: "explicit time and seeded input are allowed", files: {"modules/orders/domain/time.ts": "export const at = (ms: number) => new Date(ms);"} },
  { name: "domain cannot import platform", files: {"platform/clock.ts": pure, "modules/orders/domain/value.ts": "import { value } from '../../../platform/clock.js';"}, diagnostic: "forbidden dependency" },
  { name: "workflow cannot access module internals", files: {"modules/orders/domain/value.ts": pure, "workflows/checkout/index.ts": "import { value } from '../../modules/orders/domain/value.js';"}, diagnostic: "forbidden dependency" },
  { name: "workflow cannot access wiring", files: {"modules/orders/wiring.ts": pure, "workflows/checkout/index.ts": "import { value } from '../../modules/orders/wiring.js';"}, diagnostic: "forbidden dependency" },
  { name: "module cannot import another module", files: {"modules/pricing/index.ts": pure, "modules/orders/domain/value.ts": "import { value } from '../../pricing/index.js';"}, diagnostic: "forbidden dependency" },
  { name: "kernel cannot import platform", files: {"platform/clock.ts": pure, "kernel/value.ts": "import { value } from '../platform/clock.js';"}, diagnostic: "forbidden dependency" },
  { name: "cycle rejected", files: {"kernel/a.ts": "import './b.js';", "kernel/b.ts": "import './a.js';"}, diagnostic: "cycle:" },
  { name: "external alias rejected", files: {"kernel/value.ts": "import { value } from '@app/value';"}, diagnostic: "external/alias import" },
  { name: "unresolved relative import rejected", files: {"kernel/value.ts": "import './missing.js';"}, diagnostic: "unresolved/outside source" },
  { name: "dynamic computed import rejected", files: {"kernel/value.ts": "const name = './other.js'; import(name);"}, diagnostic: "computed import is forbidden" },
  { name: "literal dynamic import checks boundaries", files: {"platform/clock.ts": pure, "kernel/value.ts": "import('../platform/clock.js');"}, diagnostic: "forbidden dependency" },
  { name: "type-only import checks boundaries", files: {"platform/clock.ts": "export type Clock = number;", "kernel/value.ts": "type Clock = import('../platform/clock.js').Clock;"}, diagnostic: "forbidden dependency" },
  { name: "re-export checks boundaries", files: {"platform/clock.ts": pure, "kernel/value.ts": "export { value } from '../platform/clock.js';"}, diagnostic: "forbidden dependency" },
  { name: "fetch rejected in domain", files: {"modules/orders/domain/value.ts": "fetch('https://example.com');"}, diagnostic: "possible side effect (fetch)" },
  { name: "uncontrolled clock rejected", files: {"kernel/value.ts": "export const now = new Date();"}, diagnostic: "uncontrolled clock" },
  { name: "Date.now rejected", files: {"kernel/value.ts": "export const now = Date.now();"}, diagnostic: "uncontrolled time/randomness" },
  { name: "Math.random rejected", files: {"modules/orders/domain/value.ts": "export const n = Math.random();"}, diagnostic: "uncontrolled time/randomness" },
  { name: "empty source tree rejected", files: {}, diagnostic: "no TypeScript sources found" }
];
