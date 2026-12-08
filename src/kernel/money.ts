// USD-only example. Integer minor units; bigint avoids floating-point rounding.
declare const centsBrand: unique symbol;
export type Cents = bigint & { readonly [centsBrand]: true };
export function cents(value: bigint): Cents {
  if (value < 0n) throw new RangeError("Negative amount");
  return value as Cents;
}
