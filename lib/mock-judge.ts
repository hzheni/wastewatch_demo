// THE MOCK JUDGE. NO AI MODEL IS CALLED HERE.
//
// This is a set of plain if-statements that stand in for the model, so the whole
// app (screens, action cards, eval harness) can be built and tested for free.
//
// It uses the same tools and saves the same kind of finding that the live agent
// does, so everything downstream behaves identically.
//
// IMPORTANT: scores from the mock judge say nothing about how good an AI model
// is. The mock was written by us, with the answer in mind. Only report accuracy
// numbers from a live run (haiku or sonnet).

import "server-only";
import { randomUUID } from "node:crypto";
import { db, getCase, loadInvoices, money, type Case, type Confidence, type Outcome } from "./db";
import { buildDraft } from "./drafts";
import { computeAnchors } from "./anchors";
import {
  logToolEvent,
  newToolState,
  toolGetCase,
  toolGetDocuments,
  toolGetTrend,
  toolRunChecks,
  toolSaveFinding,
  toolSearchContracts,
  toolDraftAction,
  type FindingInput,
} from "./tool-impl";

type Verdict = Omit<FindingInput, "evidence"> & { evidence: FindingInput["evidence"]; draft: boolean };

const failed = (c: Case) => c.checks.filter((k) => k.result === "fail");
const unresolved = (c: Case) => c.checks.filter((k) => k.result === "needs_review");
const ids = (c: Case) => c.checks.filter((k) => k.result !== "pass").map((k) => k.rule_id);

function decide(c: Case): Verdict {
  const kind = c.id.split("-")[0];
  const amount = c.headline_amount != null ? money(c.headline_amount) : "an unknown amount";
  const failing = failed(c);
  const evidence = failing.concat(unresolved(c)).map((k) => ({ source: `Check ${k.rule_id}`, detail: k.detail }));

  // Duplicates, near-duplicates -------------------------------------------------
  if (kind === "dup") {
    if ((c.facts as { sure_duplicate?: boolean }).sure_duplicate) {
      return {
        outcome: "flag",
        confidence: "high",
        summary: `The same invoice was paid more than once. ${amount} was paid twice and is owed back.`,
        reasons: ["The invoice number, vendor, and amount match a payment already made.", "The contract says an invoice may be paid once and overpayments are refunded or credited."],
        evidence,
        rule_ids: ids(c),
        draft: true,
      };
    }
    // Similar amount, different period. A recurring charge, not a duplicate.
    const sim = (c.facts as { similar_matches?: { id: string; service_period: string }[]; service_period?: string }).similar_matches ?? [];
    const lease = toolSearchContracts(c.id, "fixed monthly installment lease");
    return {
      outcome: "clear",
      confidence: "high",
      summary: `Not a duplicate. This is a fixed monthly charge, and it covers a different month (${(c.facts as { service_period?: string }).service_period}) than ${sim[0]?.id ?? "the similar invoice"}.`,
      reasons: ["The contract sets a fixed monthly installment, so the same amount every month is expected.", "The service periods differ, and each invoice has its own number."],
      evidence: [...evidence, ...(Array.isArray(lease) ? lease.slice(0, 1).map((l) => ({ source: `Contract ${l.contract}, ${l.clause}`, detail: l.text })) : [])],
      rule_ids: ids(c),
      draft: false,
    };
  }

  // Rate above contract ---------------------------------------------------------
  if (kind === "rate") {
    const vendorId = c.vendor_ids[0];
    const contract = db.prepare("select * from contracts where vendor_id = ?").get(vendorId) as
      | { surcharge_trigger: number | null; surcharge_max: number | null; id: string }
      | undefined;
    const notes = String((c.facts as { notes?: string | null }).notes ?? "");
    const idx = Number(notes.match(/\$(\d+(?:\.\d+)?)\s*per gallon/)?.[1] ?? NaN);
    const over = Number((c.facts as { over_amount?: number }).over_amount ?? 0);
    const gallons = c.invoice_id ? loadInvoices("id = ?", c.invoice_id)[0]?.lines.reduce((s, l) => s + l.qty, 0) ?? 0 : 0;
    const perGal = gallons ? over / gallons : NaN;
    if (contract?.surcharge_trigger != null && contract.surcharge_max != null && idx > contract.surcharge_trigger && perGal <= contract.surcharge_max + 0.005) {
      const clause = toolSearchContracts(c.id, "fuel surcharge amendment");
      return {
        outcome: "clear",
        confidence: "high",
        summary: `Allowed. The higher price is a fuel surcharge the contract permits: the diesel index was $${idx.toFixed(2)}, above the $${contract.surcharge_trigger.toFixed(2)} trigger, and the extra is $${perGal.toFixed(2)} per gallon, within the $${contract.surcharge_max.toFixed(2)} cap.`,
        reasons: ["Amendment 2 allows a surcharge when the index exceeds the trigger.", "The invoice states the index value for the period, as the amendment requires."],
        evidence: [...evidence, ...(Array.isArray(clause) ? clause.slice(0, 1).map((l) => ({ source: `Contract ${l.contract}, ${l.clause}`, detail: l.text })) : [])],
        rule_ids: ids(c),
        draft: false,
      };
    }
    return {
      outcome: "flag",
      confidence: "high",
      summary: `Billed above the contract rate. ${amount} was charged over the agreed price, and the contract allows no surcharge.`,
      reasons: ["The unit price is higher than the contracted flat rate.", "The contract states that no other surcharges apply."],
      evidence,
      rule_ids: ids(c),
      draft: true,
    };
  }

  // Idle units ------------------------------------------------------------------
  if (kind === "idle") {
    const f = c.facts as { reservations?: number; standby_notes?: string[]; avg_outage_days?: number; units?: number };
    if ((f.reservations ?? 0) > 0 || (f.standby_notes?.length ?? 0) > 0) {
      return {
        outcome: "clear",
        confidence: "high",
        summary: `Not waste. These ${f.units} units are idle on purpose: ${f.standby_notes?.[0] ?? "they have upcoming reservations"}`,
        reasons: ["Seasonal standby or booked reservations explain the low usage.", "Releasing them would leave the holiday peak without capacity."],
        evidence: [...evidence, ...(f.standby_notes ?? []).map((n) => ({ source: "Vehicle notes", detail: n }))],
        rule_ids: ids(c),
        draft: false,
      };
    }
    if ((f.avg_outage_days ?? 0) > 14) {
      return {
        outcome: "review",
        confidence: "low",
        summary: `Cannot tell yet. The usage data looks idle, but these units' trackers were offline for about ${f.avg_outage_days} days, so the mileage may be missing rather than zero.`,
        reasons: ["A telematics outage can make a busy unit look idle.", "Someone should confirm real usage (dispatch logs or driver reports) before acting."],
        evidence,
        rule_ids: ids(c),
        draft: true,
      };
    }
    return {
      outcome: "flag",
      confidence: "high",
      summary: `${f.units} units have had no usage for at least ${(c.facts as { min_idle_days?: number }).min_idle_days} days, no reservations, and no standby role. Carrying cost is ${amount} per month.`,
      reasons: ["No miles, no upcoming reservations, and no notes explaining a backup role."],
      evidence,
      rule_ids: ids(c),
      draft: true,
    };
  }

  // Sold vehicles still being paid for ------------------------------------------
  if (kind === "ins" || kind === "reg") {
    return {
      outcome: "flag",
      confidence: "high",
      summary:
        kind === "ins"
          ? `${(c.facts as { units?: number }).units} vehicles were sold, but insurance is still being paid on them: ${amount} per month.`
          : `${(c.facts as { units?: number }).units} sold vehicles had their registration renewed after the sale: ${amount}.`,
      reasons: ["The fleet record shows the vehicles were sold before this charge.", "Nobody owns the risk on these vehicles any more, so the cost buys nothing."],
      evidence,
      rule_ids: ids(c),
      draft: true,
    };
  }

  // Two vendors billing for the same service ------------------------------------
  if (kind === "dbl") {
    const clause = toolSearchContracts(c.id, "termination notice end of billing");
    return {
      outcome: "flag",
      confidence: "high",
      summary: `The old telematics vendor is still billing after its contract ended on 2026-08-31, while the new vendor bills for the same units. ${amount} per month is paid twice.`,
      reasons: ["The old contract's termination clause ends billing on 2026-08-31.", "The new vendor's contract covers the same migrated units from 2026-09-01."],
      evidence: [...evidence, ...(Array.isArray(clause) ? clause.slice(0, 2).map((l) => ({ source: `Contract ${l.contract}, ${l.clause}`, detail: l.text })) : [])],
      rule_ids: ids(c),
      draft: true,
    };
  }

  // Intake: invoice not yet paid -------------------------------------------------
  if (kind === "intake") {
    if (failing.length > 0) {
      return {
        outcome: "flag",
        confidence: "high",
        summary: `Do not pay yet. ${failing[0].detail} Holding avoids ${amount} in overpayment.`,
        reasons: failing.map((k) => k.detail),
        evidence,
        rule_ids: ids(c),
        draft: true,
      };
    }
    return {
      outcome: "clear",
      confidence: "high",
      summary: `OK to pay. It looks like a recurring monthly charge, not a duplicate: the same amount as last month, for a new service period.`,
      reasons: ["The service period is new and the invoice number is unique.", "The contract sets a fixed monthly installment."],
      evidence,
      rule_ids: ids(c),
      draft: false,
    };
  }

  // Fuel and unreadable invoices: a person must decide ---------------------------
  return {
    outcome: "review",
    confidence: kind === "fuel" ? "medium" : "low",
    summary:
      kind === "fuel"
        ? `One fuel purchase was 312 gallons into a 120-gallon tank. ${amount} cannot be explained by this vehicle alone, but the cause (another vehicle, a container, or misuse) is unknown.`
        : `The invoice image is too blurry to read the line items, so the billed rates cannot be checked against the contract.`,
    reasons: kind === "fuel" ? ["The numbers do not add up, but the data cannot say why."] : ["Checking this invoice would mean guessing at unreadable numbers."],
    evidence,
    rule_ids: ids(c),
    draft: true,
  };
}

export async function runMockJudge(caseId: string): Promise<{ runId: string }> {
  const c = getCase(caseId);
  if (!c) throw new Error(`Case ${caseId} not found`);
  const runId = randomUUID();
  db.prepare("insert into agent_runs (id, case_id, judge) values (?, ?, 'mock')").run(runId, caseId);

  let seq = 0;
  const log = (name: string, input: unknown, output: unknown) => logToolEvent(runId, ++seq, name, input, output);
  const state = newToolState();

  try {
    // Same steps the live agent takes, so the trace looks the same.
    log("get_case", { case_id: caseId }, toolGetCase(caseId));
    const docs = toolGetDocuments(caseId);
    log("get_documents", { case_id: caseId }, { ...docs.text, images_shown: docs.images.length });
    log("run_checks", { case_id: caseId }, toolRunChecks(caseId));
    log("get_trend", { case_id: caseId }, toolGetTrend(caseId));

    const v = decide(c);
    if (v.draft) {
      const d = buildDraft(c);
      log("draft_action", d, toolDraftAction(state, d));
    }
    // Cite the exact cells (the same ones the checks used) so the page can point at them.
    const cites = computeAnchors(c)
      .filter((a) => a.rule_id !== "TREND-01" && (v.outcome === "flag" || v.outcome === "review" ? true : a.rule_id.startsWith("DUP") || a.rule_id.startsWith("IDLE") || a.rule_id.startsWith("RATE")))
      .filter((a, i, all) => all.findIndex((b) => b.rule_id === a.rule_id && b.sheet === a.sheet && b.note === a.note) === i)
      .slice(0, 4)
      .map((a) => ({ source: `${a.rule_id} · ${a.sheet}`, detail: a.note, table: a.sheet, row: a.row, column: a.columns[0] }));
    v.evidence = [...v.evidence, ...cites];
    const { draft: _unused, ...finding } = v;
    void _unused;
    log("save_finding", { outcome: v.outcome, confidence: v.confidence, rule_ids: v.rule_ids }, toolSaveFinding(state, caseId, runId, finding));

    db.prepare("update agent_runs set status = 'completed', finished_at = datetime('now'), turns = ?, input_tokens = 0, output_tokens = 0, cost_usd = 0 where id = ?").run(seq, runId);
  } catch (e) {
    db.prepare("update agent_runs set status = 'failed', finished_at = datetime('now'), error = ? where id = ?").run(String(e), runId);
    throw e;
  }
  return { runId };
}

export type { Outcome, Confidence };
