import type { Clock } from "./clock.js";
export class ManualClock implements Clock {
  constructor(private time: number) {}
  now(): number { return this.time; }
  advance(ms: number): void {
    if (!Number.isSafeInteger(ms) || ms < 0) throw new RangeError("Invalid duration");
    this.time += ms;
  }
}
