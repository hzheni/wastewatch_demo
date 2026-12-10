// The source spreadsheets. In a real company these would be exports from
// the systems that already exist (ERP, fleet system, insurer, fuel card).
// Here they are views of the demo database, shown as spreadsheets and
// downloadable as CSV.
//
// Each row has a stable key so the agent and the checks can point at it:
//   invoice lines  "INV-88214:1"      payments  "12"       fleet  "TRK-20418"
//   insurance "7"   registrations "3"   fuel "F-0912"   rates "C-KEY:standard_tow"
//   history "keystone_per_tow:2026-09"

import "server-only";
import { all, loadInvoices, vendorName } from "./db";

export type SheetId = "invoices" | "payments" | "fleet" | "insurance" | "registrations" | "fuel" | "rates" | "history";
export type Cell = string | number | null;
export type SheetRow = { key: string; cells: Record<string, Cell> };
export type Sheet = {
  id: SheetId;
  title: string;
  file: string; // the file name it would have as an export
  source: string; // the system it comes from
  columns: string[];
  numeric: string[];
  rows: SheetRow[];
};

export const SHEET_ORDER: SheetId[] = ["invoices", "payments", "fleet", "insurance", "registrations", "fuel", "rates", "history"];

const META: Record<SheetId, Pick<Sheet, "title" | "file" | "source" | "columns" | "numeric">> = {
  invoices: {
    title: "Invoice lines",
    file: "ap_invoice_lines.csv",
    source: "Accounts payable system (invoices as entered)",
    columns: ["invoice_no", "vendor", "po", "invoice_date", "service_period", "description", "qty", "unit_price", "amount", "status"],
    numeric: ["qty", "unit_price", "amount"],
  },
  payments: {
    title: "Payments ledger",
    file: "ap_payments.csv",
    source: "Accounts payable system (payments made)",
    columns: ["payment_id", "invoice_no", "vendor", "paid_on", "reference", "amount"],
    numeric: ["amount"],
  },
  fleet: {
    title: "Fleet and utilization",
    file: "fleet_units.csv",
    source: "Fleet management system and telematics",
    columns: ["unit", "type", "depot", "status", "sold_date", "lease_monthly", "insurance_monthly", "tank_capacity_gal", "last_activity", "miles_60d", "reservations_next_30d", "telematics_outage_days", "standby_note"],
    numeric: ["lease_monthly", "insurance_monthly", "tank_capacity_gal", "miles_60d", "reservations_next_30d", "telematics_outage_days"],
  },
  insurance: {
    title: "Insurance policy schedule",
    file: "insurance_schedule.csv",
    source: "Insurance broker policy schedule",
    columns: ["row", "policy_no", "unit", "monthly_premium", "active", "cancelled_on"],
    numeric: ["monthly_premium"],
  },
  registrations: {
    title: "Registration renewals",
    file: "registrations.csv",
    source: "State registration records",
    columns: ["row", "unit", "renewed_on", "amount"],
    numeric: ["amount"],
  },
  fuel: {
    title: "Fuel card transactions",
    file: "fuel_card.csv",
    source: "Fuel card portal",
    columns: ["txn_id", "card_last4", "unit", "txn_date", "gallons", "price_per_gal", "amount"],
    numeric: ["gallons", "price_per_gal", "amount"],
  },
  rates: {
    title: "Contract rate caps",
    file: "contract_rates.csv",
    source: "Contract rate cards (from signed contracts)",
    columns: ["vendor", "contract_id", "service_code", "unit", "cap_amount"],
    numeric: ["cap_amount"],
  },
  history: {
    title: "Monthly spend history",
    file: "spend_history.csv",
    source: "Accounts payable, last 12 months",
    columns: ["metric", "month", "value", "note"],
    numeric: ["value"],
  },
};

export function loadSheet(id: SheetId): Sheet {
  const meta = META[id];
  let rows: SheetRow[] = [];

  if (id === "invoices") {
    rows = loadInvoices().flatMap((i) =>
      i.lines.map((l, n) => ({
        key: `${i.id}:${n + 1}`,
        cells: { invoice_no: i.invoice_no, vendor: vendorName(i.vendor_id), po: i.po, invoice_date: i.invoice_date, service_period: i.service_period, description: l.description, qty: l.qty, unit_price: l.unit_price, amount: l.amount, status: i.status },
      }))
    );
  } else if (id === "payments") {
    rows = all<{ id: number; invoice_no: string; vendor_id: string; paid_on: string; reference: string; amount: number }>(
      "select p.id, i.invoice_no, i.vendor_id, p.paid_on, p.reference, p.amount from payments p join invoices i on i.id = p.invoice_id order by p.paid_on, p.id"
    ).map((p) => ({ key: String(p.id), cells: { payment_id: p.id, invoice_no: p.invoice_no, vendor: vendorName(p.vendor_id), paid_on: p.paid_on, reference: p.reference, amount: p.amount } }));
  } else if (id === "fleet") {
    rows = all<Record<string, Cell> & { unit: string }>(
      `select v.unit, v.type, v.depot, v.status, v.sold_date, v.lease_monthly, v.insurance_monthly, v.tank_capacity_gal, u.last_activity, u.miles_60d, u.reservations_next_30d, u.telematics_outage_days, v.standby_note
         from vehicles v join usage u on u.unit = v.unit order by v.depot, v.type, v.unit`
    ).map((v) => ({ key: v.unit, cells: v }));
  } else if (id === "insurance") {
    rows = all<{ id: number; policy_no: string; unit: string; monthly_premium: number; active: number; cancelled_on: string | null }>("select * from insurance_policies order by policy_no, unit").map((p) => ({
      key: String(p.id),
      cells: { row: p.id, policy_no: p.policy_no, unit: p.unit, monthly_premium: p.monthly_premium, active: p.active ? "yes" : "no", cancelled_on: p.cancelled_on },
    }));
  } else if (id === "registrations") {
    rows = all<{ id: number; unit: string; renewed_on: string; amount: number }>("select * from registrations order by renewed_on, unit").map((r) => ({
      key: String(r.id),
      cells: { row: r.id, unit: r.unit, renewed_on: r.renewed_on, amount: r.amount },
    }));
  } else if (id === "fuel") {
    rows = all<{ id: string; card_last4: string; unit: string; txn_date: string; gallons: number; price_per_gal: number; amount: number }>("select * from fuel_txns order by txn_date, id").map((f) => ({
      key: f.id,
      cells: { txn_id: f.id, card_last4: f.card_last4, unit: f.unit, txn_date: f.txn_date, gallons: f.gallons, price_per_gal: f.price_per_gal, amount: f.amount },
    }));
  } else if (id === "rates") {
    rows = all<{ contract_id: string; vendor_id: string; service_code: string; unit: string; cap_amount: number }>(
      "select r.contract_id, c.vendor_id, r.service_code, r.unit, r.cap_amount from rate_cards r join contracts c on c.id = r.contract_id order by c.vendor_id, r.service_code"
    ).map((r) => ({ key: `${r.contract_id}:${r.service_code}`, cells: { vendor: vendorName(r.vendor_id), contract_id: r.contract_id, service_code: r.service_code, unit: r.unit, cap_amount: r.cap_amount } }));
  } else {
    rows = all<{ metric: string; month: string; value: number; note: string | null }>("select * from history order by metric, month").map((h) => ({
      key: `${h.metric}:${h.month}`,
      cells: { metric: h.metric, month: h.month, value: h.value, note: h.note },
    }));
  }
  return { id, ...meta, rows };
}

export function toCsv(sheet: Sheet): string {
  const esc = (v: Cell) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return [sheet.columns.join(","), ...sheet.rows.map((r) => sheet.columns.map((c) => esc(r.cells[c] ?? null)).join(","))].join("\n") + "\n";
}

export const sheetCounts = () => SHEET_ORDER.map((id) => ({ id, ...META[id], n: loadSheet(id).rows.length }));
