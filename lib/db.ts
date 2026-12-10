// The app's connection to the SQLite database (data/waste.db).
//
// "server-only" makes the build fail if any browser code imports this file.
// The browser never reads the database directly: it asks our Next.js server.

import "server-only";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

export const DB_PATH = path.join(process.cwd(), "data", "waste.db");
export const INVOICE_DIR = path.join(process.cwd(), "data", "invoices");

// Next.js reloads modules while you edit code. Keep one connection alive
// across reloads instead of opening a new one each time.
const g = globalThis as unknown as { __wasteDb?: Database.Database };

function open() {
  if (!fs.existsSync(DB_PATH)) {
    throw new Error("The database is missing. Run:  npm run setup");
  }
  const conn = new Database(DB_PATH);
  conn.pragma("journal_mode = WAL");
  conn.pragma("foreign_keys = ON");
  return conn;
}

export const db: Database.Database = g.__wasteDb ?? (g.__wasteDb = open());

// Small helpers so the rest of the code reads like plain questions.
export function all<T>(sql: string, ...params: unknown[]): T[] {
  return db.prepare(sql).all(...params) as T[];
}
export function one<T>(sql: string, ...params: unknown[]): T | null {
  return (db.prepare(sql).get(...params) as T | undefined) ?? null;
}
export function exec(sql: string, ...params: unknown[]) {
  return db.prepare(sql).run(...params);
}

// ---------------------------------------------------------------------------
// Row types: what one row of each table looks like in TypeScript.
// They mirror db/schema.sql.
// ---------------------------------------------------------------------------

export type Outcome = "flag" | "clear" | "review";
export type Confidence = "high" | "medium" | "low";

export type InvoiceLine = {
  description: string;
  service_code: string;
  qty: number;
  unit_price: number;
  amount: number;
  unit_ids?: string[];
  service_date?: string;
};

export type InvoiceRow = {
  id: string;
  vendor_id: string;
  invoice_no: string;
  po: string | null;
  invoice_date: string;
  service_period: string;
  total: number;
  lines: string; // JSON
  notes: string | null;
  status: "paid" | "pending" | "held" | "released";
  image_file: string | null;
  legibility: "clear" | "partly_readable" | "unreadable";
};

export type Invoice = Omit<InvoiceRow, "lines"> & {
  lines: InvoiceLine[];
  payments: PaymentRow[];
};

export type PaymentRow = { id: number; invoice_id: string; paid_on: string; reference: string; amount: number };

export type VehicleRow = {
  unit: string;
  type: string;
  depot: string;
  depot_name: string;
  status: "active" | "sold";
  sold_date: string | null;
  lease_monthly: number;
  insurance_monthly: number;
  tank_capacity_gal: number | null;
  standby_note: string | null;
};

export type UsageRow = {
  unit: string;
  last_activity: string | null;
  miles_60d: number;
  reservations_next_30d: number;
  telematics_outage_days: number;
};

export type Check = {
  rule_id: string;
  title: string;
  // pass:         nothing wrong here
  // fail:         breaks the rule
  // needs_review: code cannot decide; a person (or the agent) has to judge
  result: "pass" | "fail" | "needs_review";
  detail: string;
};

export type Sizing = {
  method: string;
  lines: { label: string; amount: number }[];
};

export type CaseRow = {
  id: string;
  mode: "audit" | "intake";
  type: string;
  title: string;
  subtitle: string | null;
  vendor_ids: string; // JSON
  depot: string | null;
  invoice_id: string | null;
  headline_amount: number | null;
  recurrence: "one_time" | "monthly";
  sizing: string; // JSON
  checks: string; // JSON
  not_checked: string; // JSON
  refs: string; // JSON
  facts: string; // JSON
  detected_at: string;
};

export type Refs = { invoices?: string[]; units?: string[]; policies?: string[]; fuel_txns?: string[] };

export type Case = Omit<CaseRow, "vendor_ids" | "sizing" | "checks" | "not_checked" | "refs" | "facts"> & {
  vendor_ids: string[];
  sizing: Sizing;
  checks: Check[];
  not_checked: string[];
  refs: Refs;
  facts: Record<string, unknown>;
};

export type FindingRow = {
  id: string;
  run_id: string;
  case_id: string;
  outcome: Outcome;
  confidence: Confidence;
  summary: string;
  reasons: string; // JSON
  evidence: string; // JSON
  rule_ids: string; // JSON
  draft: string | null; // JSON
  created_at: string;
};

// One piece of evidence. table/row/column (optional) point at a cell in a source spreadsheet.
export type Evidence = { source: string; detail: string; table?: string; row?: string; column?: string };

export type Draft = {
  kind: "vendor_dispute" | "insurer_cancellation" | "fleet_ticket" | "ap_hold";
  to: string;
  subject: string;
  body: string;
};

export type Finding = Omit<FindingRow, "reasons" | "evidence" | "rule_ids" | "draft"> & {
  reasons: string[];
  evidence: Evidence[];
  rule_ids: string[];
  draft: Draft | null;
};

export type AgentRun = {
  id: string;
  case_id: string;
  judge: string;
  status: "running" | "completed" | "failed";
  started_at: string;
  finished_at: string | null;
  turns: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  cost_usd: number | null;
  error: string | null;
};

export type ToolEvent = {
  id: number;
  run_id: string;
  seq: number;
  tool_name: string;
  input: unknown;
  output: unknown;
  is_error: boolean;
};

export type DecisionRow = {
  id: number;
  case_id: string;
  finding_id: string | null;
  decision: "approved" | "dismissed" | "needs_info";
  reason: string | null;
  decided_by: string;
  decided_at: string;
};

export type ActionRow = {
  id: number;
  case_id: string;
  kind: Draft["kind"];
  owner: string;
  channel: string;
  subject: string | null;
  message: string;
  status: "sent" | "recovered";
  sent_at: string;
  recovered_amount: number | null;
  recovered_at: string | null;
};

// ---------------------------------------------------------------------------
// Parsing helpers: turn the JSON text columns back into objects.
// ---------------------------------------------------------------------------

export function parseCase(row: CaseRow): Case {
  return {
    ...row,
    vendor_ids: JSON.parse(row.vendor_ids),
    sizing: JSON.parse(row.sizing),
    checks: JSON.parse(row.checks),
    not_checked: JSON.parse(row.not_checked),
    refs: JSON.parse(row.refs),
    facts: JSON.parse(row.facts),
  };
}

export function parseFinding(row: FindingRow): Finding {
  return {
    ...row,
    reasons: JSON.parse(row.reasons),
    evidence: JSON.parse(row.evidence),
    rule_ids: JSON.parse(row.rule_ids),
    draft: row.draft ? JSON.parse(row.draft) : null,
  };
}

export function getCase(id: string): Case | null {
  const row = one<CaseRow>("select * from cases where id = ?", id);
  return row ? parseCase(row) : null;
}

export function loadInvoices(where = "1=1", ...params: unknown[]): Invoice[] {
  const rows = all<InvoiceRow>(`select * from invoices where ${where} order by invoice_date, id`, ...params);
  const pays = all<PaymentRow>("select * from payments order by paid_on, id");
  return rows.map((r) => ({
    ...r,
    lines: JSON.parse(r.lines) as InvoiceLine[],
    payments: pays.filter((p) => p.invoice_id === r.id),
  }));
}

export const money = (n: number | null | undefined) =>
  n == null ? "n/a" : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const vendorName = (id: string) => one<{ name: string }>("select name from vendors where id = ?", id)?.name ?? id;
