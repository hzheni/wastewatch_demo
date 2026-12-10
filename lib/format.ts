export const m0 = (n: number | null | undefined) => (n == null ? "n/a" : `$${Math.round(n).toLocaleString("en-US")}`);
export const m2 = (n: number | null | undefined) =>
  n == null ? "n/a" : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
