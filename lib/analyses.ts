// Groups the individual rule checks into the kinds of analysis a person
// would recognize: duplicate check, anomaly check, trend comparison, and so on.

import type { Check } from "./db";

export type Family = { id: string; title: string; what: string; reads: string; rules: string[] };

export const FAMILIES: Family[] = [
  { id: "dup", title: "Duplicate check", what: "Looks for the same invoice paid twice, a second invoice that is nearly identical, or the same amount repeated by one vendor.", reads: "Invoice lines, Payments ledger", rules: ["DUP-01", "DUP-02", "DUP-03"] },
  { id: "price", title: "Price and amount anomaly check", what: "Compares what was billed with the rate caps in the contract, and fuel purchases with the size of the tank.", reads: "Invoice lines, Contract rate caps, Fuel card transactions, Fleet", rules: ["RATE-01", "FUEL-01"] },
  { id: "overlap", title: "Overlap check", what: "Looks for two vendors billing for the same service in the same period.", reads: "Invoice lines", rules: ["DBL-01"] },
  { id: "doc", title: "Document readability check", what: "Checks whether the invoice image can be read well enough to verify the line items.", reads: "Invoice images", rules: ["DOC-01"] },
  { id: "util", title: "Utilization check", what: "Finds units with no use, then looks for reasons that would explain it: a reservation, a standby role, or a broken tracker.", reads: "Fleet and utilization", rules: ["IDLE-01", "IDLE-02", "IDLE-03"] },
  { id: "retired", title: "Retired-asset check", what: "Looks for insurance or registration costs on vehicles the fleet system marks as sold.", reads: "Insurance schedule, Registrations, Fleet", rules: ["RET-01", "RET-02"] },
];

export type Group = { family: Family; checks: Check[]; result: "pass" | "fail" | "needs_review" };

export function groupChecks(checks: Check[]): Group[] {
  return FAMILIES.map((family) => {
    const mine = checks.filter((k) => family.rules.includes(k.rule_id));
    const result: Group["result"] = mine.some((k) => k.result === "fail") ? "fail" : mine.some((k) => k.result === "needs_review") ? "needs_review" : "pass";
    return { family, checks: mine, result };
  }).filter((g) => g.checks.length > 0);
}
