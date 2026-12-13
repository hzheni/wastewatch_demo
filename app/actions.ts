"use server";

// The ONLY place where anything is acted on, and only after a person clicks.
// The AI agent has no way to reach this file.

import { revalidatePath } from "next/cache";
import { db, getCase, one, type Draft, type FindingRow } from "@/lib/db";
import { buildDraft } from "@/lib/drafts";
import { review, type JudgeName } from "@/lib/judge";
import { ACTION_INFO } from "@/lib/labels";
import { runDetection } from "@/lib/waste-checks";

const USER = "Demo user (AP analyst)";
const refresh = () => revalidatePath("/", "layout");

export async function runDetectionAction() {
  runDetection();
  refresh();
}

export async function reviewOneAction(caseId: string, judge: JudgeName) {
  await review(caseId, judge);
  refresh();
}

// Review every case that has no finding yet from this judge. Three at a time.
export async function reviewAllAction(judge: JudgeName, mode: "audit" | "intake") {
  const ids = db
    .prepare(
      `select id from cases c where mode = ? and not exists (
         select 1 from findings f join agent_runs r on r.id = f.run_id where f.case_id = c.id and r.judge = ?)`
    )
    .all(mode, judge)
    .map((r) => (r as { id: string }).id);
  const queue = [...ids];
  const worker = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      try {
        await review(id, judge);
      } catch (e) {
        console.error(`Review of ${id} failed:`, e);
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  refresh();
}

export async function decideAction(formData: FormData) {
  const caseId = String(formData.get("case_id"));
  const decision = String(formData.get("decision")) as "approved" | "dismissed" | "needs_info";
  const reason = String(formData.get("reason") ?? "").trim();
  const c = getCase(caseId);
  const f = one<FindingRow>("select * from findings where case_id = ? order by created_at desc, rowid desc limit 1", caseId);
  if (!c || !f) throw new Error("Nothing to decide yet. Run the review first.");
  if (decision === "dismissed" && reason.length < 3) throw new Error("Please give a reason for dismissing. It is kept in the audit trail.");

  db.prepare("insert into decisions (case_id, finding_id, decision, reason, decided_by) values (?, ?, ?, ?, ?)").run(caseId, f.id, decision, reason || null, USER);

  if (decision === "approved") {
    approveCase(caseId, f, String(formData.get("message") ?? "").trim());
    // Prevention: approving a pre-payment flag puts the invoice on hold.
    if (c.mode === "intake" && c.invoice_id) db.prepare("update invoices set status = 'held' where id = ?").run(c.invoice_id);
  }
  // Prevention: a person agrees an invoice is fine, so it can go to payment.
  if (decision === "dismissed" && c.mode === "intake" && c.invoice_id) {
    db.prepare("update invoices set status = 'released' where id = ?").run(c.invoice_id);
  }
  refresh();
}


// Records the action for an approved case. Nothing is sent from here.
function approveCase(caseId: string, f: FindingRow, message = "", channel?: string) {
  const c = getCase(caseId);
  if (!c) return;
  const saved: Draft | null = f.draft ? JSON.parse(f.draft) : null;
  const draft = saved ?? buildDraft(c);
  const info = ACTION_INFO[draft.kind];
  db.prepare("insert into actions (case_id, kind, owner, channel, subject, message, status) values (?, ?, ?, ?, ?, ?, 'sent')").run(
    caseId, draft.kind, info.owner, channel ?? info.channel, draft.subject, message || draft.body
  );
}

// "Mark as sent" on the owner email report: approves each included case.
export async function markReportSentAction(owner: string, caseIds: string[]) {
  for (const caseId of caseIds) {
    const f = one<FindingRow>("select * from findings where case_id = ? order by created_at desc, rowid desc limit 1", caseId);
    const already = one<{ n: number }>("select count(*) n from decisions where case_id = ?", caseId);
    if (!f || (already?.n ?? 0) > 0) continue;
    db.prepare("insert into decisions (case_id, finding_id, decision, reason, decided_by) values (?, ?, 'approved', ?, ?)").run(
      caseId, f.id, `Included in the email report to ${owner}`, USER
    );
    approveCase(caseId, f, "", `Email report to ${owner}`);
  }
  refresh();
}

export async function releaseInvoiceAction(formData: FormData) {
  const caseId = String(formData.get("case_id"));
  const c = getCase(caseId);
  if (!c?.invoice_id) return;
  db.prepare("update invoices set status = 'released' where id = ?").run(c.invoice_id);
  db.prepare("insert into decisions (case_id, finding_id, decision, reason, decided_by) values (?, null, 'dismissed', 'Released for payment', ?)").run(caseId, USER);
  refresh();
}

export async function recordRecoveryAction(formData: FormData) {
  const caseId = String(formData.get("case_id"));
  const amount = Number(formData.get("amount"));
  if (!(amount >= 0)) throw new Error("Enter the amount recovered.");
  db.prepare(
    `update actions set status = 'recovered', recovered_amount = ?, recovered_at = datetime('now')
      where id = (select max(id) from actions where case_id = ?)`
  ).run(amount, caseId);
  refresh();
}

export async function resetDemoAction() {
  db.exec("delete from actions; delete from decisions; delete from tool_events; delete from findings; delete from agent_runs;");
  db.exec("update invoices set status = 'pending' where status in ('held','released')");
  refresh();
}
