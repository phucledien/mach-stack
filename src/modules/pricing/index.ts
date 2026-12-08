import { cents, type Cents } from "../../kernel/money.js";
// A small capability needs no artificial domain/operations/adapters folders.
export function quote(unitPrice: Cents, quantity: number): Cents {
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw new RangeError("Invalid quantity");
  return cents(unitPrice * BigInt(quantity));
}
