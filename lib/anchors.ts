// Points at the exact rows and cells that made a check fire.
//
// An anchor says: "in THIS sheet, in THIS row, look at THESE columns, because
// of THIS check." The case page highlights them. They are computed by code
// from the check results, so they are always accurate. The live agent can add
// its own pointers too (cited in its finding).

import "server-only";
import { all, loadInvoices, money, one, type Case, type Finding } from "./db";
import { getTrend } from "./trends";
import type { SheetId } from "./sheets";

export type Anchor = {
  sheet: SheetId;
  row: string; // row key, see lib/sheets.ts
  columns: string[];
  rule_id: string;
  note: string;
  by: "check" | "agent";
};

export const ruleId = (k: { rule_id: string }) => k.rule_id;

export function computeAnchors(c: Case): Anchor[] {
  const out: Anchor[] = [];
  const add = (a: Omit<Anchor, "by">) => out.push({ ...a, by: "check" });
  const open = c.checks.filter((k) => k.result !== "pass").map((k) => k.rule_id);
  const invIds = [...new Set(c.refs.invoices ?? [])];
  const invoices = invIds.length ? loadInvoices(`id in (${invIds.map(() => "?").join(",")})`, ...invIds) : [];
  const units = c.refs.units ?? [];

  // ---- duplicates -----------------------------------------------------------
  if (open.includes("DUP-01")) {
    for (const i of invoices) {
      const pays = all<{ id: number; paid_on: string; amount: number }>("select id, paid_on, amount from payments where invoice_id = ? order by paid_on, id", i.id);
      pays.forEach((p, n) =>
        add({
          sheet: "payments", row: String(p.id), columns: ["invoice_no", "amount"], rule_id: "DUP-01",
          note: pays.length > 1 ? (n === 0 ? `First payment of ${i.invoice_no}` : `${i.invoice_no} paid again for the same amount`) : `${i.invoice_no} was already paid`,
        })
      );
      i.lines.forEach((_, n) => add({ sheet: "invoices", row: `${i.id}:${n + 1}`, columns: ["invoice_no", "amount"], rule_id: "DUP-01", note: i.status === "pending" ? "Waiting for payment, but this invoice number is already paid" : "Invoice number paid more than once" }));
    }
  }
  if (open.includes("DUP-02")) {
    for (const i of invoices) i.lines.forEach((_, n) => add({ sheet: "invoices", row: `${i.id}:${n + 1}`, columns: ["invoice_no", "po", "service_period", "amount"], rule_id: "DUP-02", note: "Same vendor, PO, period and amount as another invoice" }));
  }
  if (open.includes("DUP-03")) {
    for (const i of invoices) i.lines.forEach((_, n) => add({ sheet: "invoices", row: `${i.id}:${n + 1}`, columns: ["service_period", "amount"], rule_id: "DUP-03", note: "Same amount as another invoice, but a different service period" }));
  }

  // ---- price above contract ------------------------------------------------
  if (open.includes("RATE-01")) {
    for (const i of invoices) {
      i.lines.forEach((l, n) => {
        const cap = one<{ contract_id: string; cap_amount: number }>(
          "select r.contract_id, r.cap_amount from rate_cards r join contracts c on c.id = r.contract_id where c.vendor_id = ? and r.service_code = ?",
          i.vendor_id, l.service_code
        );
        if (cap && l.unit_price > cap.cap_amount + 0.005) {
          add({ sheet: "invoices", row: `${i.id}:${n + 1}`, columns: ["unit_price"], rule_id: "RATE-01", note: `Billed ${money(l.unit_price)}, contract cap ${money(cap.cap_amount)}` });
          add({ sheet: "rates", row: `${cap.contract_id}:${l.service_code}`, columns: ["cap_amount"], rule_id: "RATE-01", note: "The contract rate this line is compared with" });
        }
      });
    }
  }

  // ---- two vendors, same service ------------------------------------------
  if (open.includes("DBL-01")) {
    for (const i of invoices) i.lines.forEach((_, n) => add({ sheet: "invoices", row: `${i.id}:${n + 1}`, columns: ["vendor", "service_period", "amount"], rule_id: "DBL-01", note: "Billing for a service another vendor also bills for in this period" }));
  }
  if (open.includes("DOC-01")) {
    for (const i of invoices) i.lines.forEach((_, n) => add({ sheet: "invoices", row: `${i.id}:${n + 1}`, columns: ["amount"], rule_id: "DOC-01", note: "Invoice image is hard to read, so only the total was entered" }));
  }

  // ---- idle units -----------------------------------------------------------
  if (open.includes("IDLE-01")) units.forEach((u) => add({ sheet: "fleet", row: u, columns: ["last_activity", "miles_60d"], rule_id: "IDLE-01", note: "Little or no use in 60 days" }));
  if (open.includes("IDLE-02")) units.forEach((u) => add({ sheet: "fleet", row: u, columns: ["reservations_next_30d", "standby_note"], rule_id: "IDLE-02", note: "Reserved or on standby, which may explain the idle time" }));
  if (open.includes("IDLE-03")) units.forEach((u) => add({ sheet: "fleet", row: u, columns: ["telematics_outage_days"], rule_id: "IDLE-03", note: "Tracker was offline, so low mileage may be missing data" }));

  // ---- sold vehicles still costing money -------------------------------------
  if (open.includes("RET-01")) {
    const pol = c.refs.policies ?? [];
    const rows = all<{ id: number; unit: string; policy_no: string }>(`select id, unit, policy_no from insurance_policies where unit in (${units.map(() => "?").join(",") || "''"})`, ...units).filter((r) => pol.length === 0 || pol.includes(r.policy_no));
    rows.forEach((r) => add({ sheet: "insurance", row: String(r.id), columns: ["unit", "monthly_premium", "active"], rule_id: "RET-01", note: "Premium still charged for a sold vehicle" }));
    units.forEach((u) => add({ sheet: "fleet", row: u, columns: ["status", "sold_date"], rule_id: "RET-01", note: "Marked sold in the fleet system" }));
  }
  if (open.includes("RET-02")) {
    all<{ id: number }>(`select id from registrations where unit in (${units.map(() => "?").join(",") || "''"})`, ...units).forEach((r) => add({ sheet: "registrations", row: String(r.id), columns: ["unit", "renewed_on", "amount"], rule_id: "RET-02", note: "Renewed after the vehicle was sold" }));
    units.forEach((u) => add({ sheet: "fleet", row: u, columns: ["status", "sold_date"], rule_id: "RET-02", note: "Marked sold in the fleet system" }));
  }

  // ---- fuel -----------------------------------------------------------------
  if (open.includes("FUEL-01")) {
    for (const f of c.refs.fuel_txns ?? []) {
      const t = one<{ unit: string }>("select unit from fuel_txns where id = ?", f);
      add({ sheet: "fuel", row: f, columns: ["gallons"], rule_id: "FUEL-01", note: "More fuel than the tank can hold" });
      if (t) add({ sheet: "fleet", row: t.unit, columns: ["tank_capacity_gal"], rule_id: "FUEL-01", note: "The tank capacity this purchase is compared with" });
    }
  }

  // ---- trend ------------------------------------------------------------------
  const t = getTrend(c.id);
  if (t) add({ sheet: "history", row: `${t.metric}:${t.latest.month}`, columns: ["value"], rule_id: "TREND-01", note: t.summary });

  return out;
}

// Pointers the live agent chose to cite, saved inside its finding.
const SHEETS: string[] = ["invoices", "payments", "fleet", "insurance", "registrations", "fuel", "rates", "history"];
export function agentAnchors(f: Finding | null): Anchor[] {
  if (!f) return [];
  return f.evidence
    .filter((e) => e.table && e.row && SHEETS.includes(e.table))
    .map((e) => ({ sheet: e.table as SheetId, row: String(e.row), columns: e.column ? [e.column] : [], rule_id: "AGENT", note: e.detail, by: "agent" as const }));
}
