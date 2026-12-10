// Reads used by the pages. Nothing here changes data.

import "server-only";
import {
  all,
  getCase,
  loadInvoices,
  one,
  parseCase,
  parseFinding,
  type ActionRow,
  type AgentRun,
  type Case,
  type CaseRow,
  type DecisionRow,
  type Finding,
  type FindingRow,
  type ToolEvent,
} from "./db";

export type CaseListItem = {
  c: Case;
  finding: Finding | null;
  run: AgentRun | null;
  decision: DecisionRow | null;
  action: ActionRow | null;
};

function latestFinding(caseId: string): { f: Finding; run: AgentRun | null } | null {
  const row = one<FindingRow>("select * from findings where case_id = ? order by created_at desc, rowid desc limit 1", caseId);
  if (!row) return null;
  return { f: parseFinding(row), run: one<AgentRun>("select * from agent_runs where id = ?", row.run_id) };
}

export function latestDecision(caseId: string) {
  return one<DecisionRow>("select * from decisions where case_id = ? order by id desc limit 1", caseId);
}
export function latestAction(caseId: string) {
  return one<ActionRow>("select * from actions where case_id = ? order by id desc limit 1", caseId);
}

export function listCases(mode?: "audit" | "intake"): CaseListItem[] {
  const rows = all<CaseRow>(mode ? "select * from cases where mode = ? order by headline_amount desc" : "select * from cases order by headline_amount desc", ...(mode ? [mode] : []));
  return rows.map((r) => {
    const c = parseCase(r);
    const lf = latestFinding(c.id);
    return { c, finding: lf?.f ?? null, run: lf?.run ?? null, decision: latestDecision(c.id), action: latestAction(c.id) };
  });
}

export function getCaseDetail(id: string) {
  const c = getCase(id);
  if (!c) return null;
  const lf = latestFinding(id);
  const invoiceIds = [...new Set(c.refs.invoices ?? [])];
  const invoices = invoiceIds.length ? loadInvoices(`id in (${invoiceIds.map(() => "?").join(",")})`, ...invoiceIds) : [];
  const events = lf ? all<ToolEvent>("select * from tool_events where run_id = ? order by seq", lf.run?.id) : [];
  const clauses = c.vendor_ids.length
    ? all<{ vendor_id: string; contract_id: string; heading: string; text: string }>(
        `select vendor_id, contract_id, heading, text from contract_clauses where vendor_id in (${c.vendor_ids.map(() => "?").join(",")})`,
        ...c.vendor_ids
      )
    : [];
  const unitIds = c.refs.units ?? [];
  const units = unitIds.length
    ? all<{ unit: string; type: string; depot: string; status: string; sold_date: string | null; standby_note: string | null; lease_monthly: number; insurance_monthly: number; last_activity: string | null; miles_60d: number; reservations_next_30d: number; telematics_outage_days: number }>(
        `select v.unit, v.type, v.depot, v.status, v.sold_date, v.standby_note, v.lease_monthly, v.insurance_monthly,
                u.last_activity, u.miles_60d, u.reservations_next_30d, u.telematics_outage_days
           from vehicles v join usage u on u.unit = v.unit where v.unit in (${unitIds.map(() => "?").join(",")}) order by v.unit`,
        ...unitIds
      )
    : [];
  return { c, finding: lf?.f ?? null, run: lf?.run ?? null, events, invoices, clauses, units, decision: latestDecision(id), action: latestAction(id) };
}

export function dashboardTotals() {
  const items = listCases("audit");
  const t = {
    cases: items.length,
    reviewed: 0,
    flagged: 0,
    clear: 0,
    review: 0,
    flaggedMonthly: 0,
    flaggedOneTime: 0,
    approved: 0,
    approvedMonthly: 0,
    approvedOneTime: 0,
    recovered: 0,
    byType: {} as Record<string, number>,
    judge: null as string | null,
  };
  for (const { c, finding, decision, action, run } of items) {
    if (finding) {
      t.reviewed++;
      t.judge = run?.judge ?? t.judge;
    }
    if (finding?.outcome === "clear") t.clear++;
    if (finding?.outcome === "review") t.review++;
    if (finding?.outcome === "flag") {
      t.flagged++;
      const amt = c.headline_amount ?? 0;
      if (c.recurrence === "monthly") t.flaggedMonthly += amt;
      else t.flaggedOneTime += amt;
      t.byType[c.type] = (t.byType[c.type] ?? 0) + amt * (c.recurrence === "monthly" ? 12 : 1);
    }
    if (decision?.decision === "approved") {
      t.approved++;
      if (c.recurrence === "monthly") t.approvedMonthly += c.headline_amount ?? 0;
      else t.approvedOneTime += c.headline_amount ?? 0;
    }
    if (action?.status === "recovered") t.recovered += action.recovered_amount ?? 0;
  }
  return t;
}

export function pendingInvoices() {
  return loadInvoices("status in ('pending','held','released')");
}
