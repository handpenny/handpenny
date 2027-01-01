/** Token amounts. Everything is a whole number of token units until it is shown. */

export const PERCENT = 100n;

/** Turn "1420.50" into token units. Throws on anything that is not a plain amount. */
export function parseAmount(text: string, decimals: number): bigint {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text.trim());
  const whole = match?.[1];
  const fraction = match?.[2] ?? "";
  if (whole === undefined) throw new Error(`"${text}" is not an amount`);
  if (fraction.length > decimals) throw new Error(`at most ${decimals} decimal places`);
  return BigInt(whole + fraction.padEnd(decimals, "0"));
}

/** Turn token units into "1,420.50". Keeps at least `minFraction` decimals, drops other zeros. */
export function formatAmount(units: bigint, decimals: number, minFraction = 0): string {
  const sign = units < 0n ? "-" : "";
  const digits = (units < 0n ? -units : units).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals).replace(/\B(?=(\d{3})+$)/g, ",");
  const fraction = digits
    .slice(digits.length - decimals)
    .replace(/0+$/, "")
    .padEnd(Math.min(minFraction, decimals), "0");
  return sign + whole + (fraction ? `.${fraction}` : "");
}

/** What a struck bargain costs, split the way the contract splits it. */
export function split(
  step: bigint,
  price: number,
  depositPercent: number,
): { total: bigint; deposit: bigint; held: bigint } {
  const total = step * BigInt(price);
  const deposit = (total * BigInt(depositPercent)) / PERCENT;
  return { total, deposit, held: total - deposit };
}
