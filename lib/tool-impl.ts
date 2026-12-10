// What each agent tool actually does.
//
// The live agent (lib/agent.ts) and the free mock judge (lib/mock-judge.ts)
// both call these same functions. That keeps one set of rules for what the
// agent is allowed to see and do.
//
// SAFETY BY DESIGN
// Look at what is NOT here: no function pays, holds, disputes, cancels, or
// sends anything. The agent can read, run checks, draft, and save its advice.
// That is all. Only app code in app/actions.ts, after an owner clicks a button,
// can act. This is enforced by the code, not by asking the model nicely.
//
// Every function is also tied to ONE case. The agent cannot look at, or save
// anything for, a different case.

import "server-only";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getTrend } from "./trends";
import {
  all,
  db,
  getCase,
  INVOICE_DIR,
  loadInvoices,
  money,
  one,
  vendorName,
  type Case,
  type Confidence,
  type Draft,
  type Evidence,
  type Outcome,
  type UsageRow,
  type VehicleRow,
} from "./db";

// Things the tools remember during one review.
export type ToolState = { draft: Draft | null; findingId: string | null };
export const newToolState = (): ToolState => ({ draft: null, findingId: null });

function mustGetCase(caseId: string): Case {
  const c = getCase(caseId);
  if (!c) throw new Error(`Case ${caseId} not found`);
  return c;
}

// ---------------------------------------------------------------------------
// get_case
// ---------------------------------------------------------------------------
export function toolGetCase(caseId: string) {
  const c = mustGetCase(caseId);
  return {
    id: c.id,
    mode: c.mode === "intake" ? "pre-payment check of a new invoice" : "periodic audit of spend already paid",
    type: c.type,
    title: c.title,
    subtitle: c.subtitle,
    vendors: c.vendor_ids.map(vendorName),
    amount_at_risk: c.headline_amount,
    amount_basis: c.recurrence === "monthly" ? "per month, recurring" : "one time",
    how_the_amount_was_sized: c.sizing,
    involved: c.refs,
    note: "The amount was computed by code. Do not recompute it or state a different amount.",
  };
}

// ---------------------------------------------------------------------------
// get_documents: the records behind the case, plus pictures of the invoices
// ---------------------------------------------------------------------------
export function toolGetDocuments(caseId: string) {
  const c = mustGetCase(caseId);
  const invoiceIds = [...new Set(c.refs.invoices ?? [])];
  const invoices = loadInvoices().filter((i) => invoiceIds.includes(i.id));

  // The invoice the case is about comes first, then the others it was compared with.
  invoices.sort((a, b) => (a.id === c.invoice_id ? -1 : b.id === c.invoice_id ? 1 : 0));

  const units = c.refs.units ?? [];
  const unitRows = units.length
    ? all<VehicleRow & UsageRow>(
        `select v.*, u.last_activity, u.miles_60d, u.reservations_next_30d, u.telematics_outage_days
           from vehicles v join usage u on u.unit = v.unit where v.unit in (${units.map(() => "?").join(",")}) order by v.unit`,
        ...units
      )
    : [];
  const policies = units.length
    ? all(`select policy_no, unit, monthly_premium, active, cancelled_on from insurance_policies where unit in (${units.map(() => "?").join(",")}) order by unit`, ...units)
    : [];
  const registrations = units.length && c.id.startsWith("reg-")
    ? all(`select unit, renewed_on, amount from registrations where unit in (${units.map(() => "?").join(",")}) order by unit`, ...units)
    : [];
  const fuel = c.refs.fuel_txns?.length
    ? all(`select * from fuel_txns where id in (${c.refs.fuel_txns.map(() => "?").join(",")})`, ...c.refs.fuel_txns)
    : [];

  // Long lists of units would waste tokens. Show a sample, and say how many there are.
  const SAMPLE = 5;
  const text = {
    invoices: invoices.slice(0, 5).map((i) => ({
      invoice_id: i.id,
      invoice_no: i.invoice_no,
      vendor: vendorName(i.vendor_id),
      po: i.po,
      invoice_date: i.invoice_date,
      service_period: i.service_period,
      total_as_entered_by_AP: i.total,
      status: i.status,
      image_legibility: i.legibility,
      notes: i.notes,
      lines: i.lines.map((l) => ({ ...l, unit_ids: l.unit_ids ? `${l.unit_ids.length} units` : undefined })),
      payments: i.payments.map((p) => ({ paid_on: p.paid_on, reference: p.reference, amount: p.amount })),
    })),
    units: unitRows.length
      ? {
          count: unitRows.length,
          showing: Math.min(SAMPLE, unitRows.length),
          rows: unitRows.slice(0, SAMPLE),
          all_unit_ids: unitRows.map((u) => u.unit),
          note: unitRows.length > SAMPLE ? "Only a sample of rows is shown. The other units follow the same pattern unless the checks say otherwise." : undefined,
        }
      : undefined,
    insurance_policies: policies.length ? { count: policies.length, rows: policies.slice(0, SAMPLE) } : undefined,
    registrations: registrations.length ? { count: registrations.length, rows: registrations.slice(0, SAMPLE) } : undefined,
    fuel_transactions: fuel.length ? fuel : undefined,
  };

  // Pictures of the invoices (at most 2, to keep the cost down).
  const images = invoices
    .filter((i) => i.image_file)
    .slice(0, 2)
    .map((i) => ({ invoice_no: i.invoice_no, file: path.join(INVOICE_DIR, i.image_file as string) }))
    .filter((img) => fs.existsSync(img.file));

  return { text, images };
}

// ---------------------------------------------------------------------------
// search_contracts: read the contract clauses for the vendors in this case
// ---------------------------------------------------------------------------
export function toolSearchContracts(caseId: string, query: string) {
  const c = mustGetCase(caseId);
  const vendorIds = c.vendor_ids;
  const clauses = all<{ vendor_id: string; contract_id: string; heading: string; text: string }>(
    vendorIds.length
      ? `select vendor_id, contract_id, heading, text from contract_clauses where vendor_id in (${vendorIds.map(() => "?").join(",")})`
      : "select vendor_id, contract_id, heading, text from contract_clauses",
    ...vendorIds
  );
  const words = (query.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 2);
  const scored = clauses
    .map((cl) => {
      const hay = `${cl.heading} ${cl.text}`.toLowerCase();
      return { cl, score: words.filter((w) => hay.includes(w)).length };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(({ cl }) => ({ vendor: vendorName(cl.vendor_id), contract: cl.contract_id, clause: cl.heading, text: cl.text }));

  if (scored.length > 0) return scored;
  return {
    message: `No clause matched "${query}". These are all the clauses for this case:`,
    clauses: clauses.map((cl) => ({ vendor: vendorName(cl.vendor_id), contract: cl.contract_id, clause: cl.heading })),
  };
}

// ---------------------------------------------------------------------------
// run_checks: the results the code already worked out
// ---------------------------------------------------------------------------
export function toolRunChecks(caseId: string) {
  const c = mustGetCase(caseId);
  return {
    results: c.checks,
    not_checked_by_code: c.not_checked,
    note: "Trust these results and the amounts. Items in not_checked_by_code need your judgment: read the documents and the contract.",
  };
}

// ---------------------------------------------------------------------------
// find_related: history that might explain the case
// ---------------------------------------------------------------------------
export function toolFindRelated(caseId: string) {
  const c = mustGetCase(caseId);
  if (c.vendor_ids.length === 0) {
    return { message: "This case is not about one vendor. Use get_documents for the unit records." };
  }
  const history = loadInvoices(`vendor_id in (${c.vendor_ids.map(() => "?").join(",")})`, ...c.vendor_ids).map((i) => ({
    invoice_no: i.invoice_no,
    vendor: vendorName(i.vendor_id),
    invoice_date: i.invoice_date,
    service_period: i.service_period,
    total: i.total,
    status: i.status,
    paid: i.payments.map((p) => `${p.paid_on} ${p.reference}`),
  }));
  const priorCases = all<{ id: string; title: string }>(
    `select c.id, c.title from cases c where c.id != ? and c.vendor_ids like ?`,
    caseId,
    `%${c.vendor_ids[0]}%`
  );
  return { vendor_invoice_history: history, other_cases_for_this_vendor: priorCases };
}


// ---------------------------------------------------------------------------
// get_trend: how this number compares with the last 12 months
// ---------------------------------------------------------------------------
export function toolGetTrend(caseId: string) {
  mustGetCase(caseId);
  const t = getTrend(caseId);
  if (!t) return { message: "No past-months series exists for this case. Use the invoice history from find_related instead." };
  return {
    measure: t.title,
    months: t.points.map((p) => ({ month: p.month, value: p.value, event: p.note ?? undefined })),
    latest_vs_previous_6_month_average: { latest: t.latest.value, average: Math.round(t.priorMean * 100) / 100, percent_change: Math.round(t.pct * 100), verdict: t.verdict },
    summary: t.summary,
    note: "These numbers were computed by code. 'event' marks real-world changes such as a contract amendment. A change that lines up with an event may be expected.",
  };
}

// ---------------------------------------------------------------------------
// draft_action: a draft message. Nothing is sent.
// ---------------------------------------------------------------------------
export function toolDraftAction(state: ToolState, draft: Draft) {
  state.draft = draft;
  return { message: "Draft saved. It will be shown to the owner. Nothing was sent." };
}

// ---------------------------------------------------------------------------
// save_finding: the agent's advice. Written once, at the end.
// ---------------------------------------------------------------------------
export type FindingInput = {
  outcome: Outcome;
  confidence: Confidence;
  summary: string;
  reasons: string[];
  evidence: Evidence[];
  rule_ids: string[];
};

export function toolSaveFinding(state: ToolState, caseId: string, runId: string, f: FindingInput) {
  if (state.findingId) return { error: "A finding was already saved for this review." };
  const id = randomUUID();
  db.prepare(
    `insert into findings (id, run_id, case_id, outcome, confidence, summary, reasons, evidence, rule_ids, draft)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    runId,
    caseId,
    f.outcome,
    f.confidence,
    f.summary,
    JSON.stringify(f.reasons),
    JSON.stringify(f.evidence),
    JSON.stringify(f.rule_ids),
    state.draft ? JSON.stringify(state.draft) : null
  );
  state.findingId = id;
  return { message: "Finding saved. The owner will review it. You are done." };
}

// ---------------------------------------------------------------------------
// The audit trail
// ---------------------------------------------------------------------------
export function logToolEvent(runId: string, seq: number, toolName: string, input: unknown, output: unknown, isError = false) {
  db.prepare("insert into tool_events (run_id, seq, tool_name, input, output, is_error) values (?, ?, ?, ?, ?, ?)").run(
    runId,
    seq,
    toolName,
    JSON.stringify(input ?? null),
    JSON.stringify(output ?? null),
    isError ? 1 : 0
  );
}

export function caseSummaryLine(c: Case) {
  return `${c.title} (${c.headline_amount != null ? money(c.headline_amount) : "amount unknown"}${c.recurrence === "monthly" ? " per month" : ""})`;
}

export { one };
