// Scores a judge against the answer key.
//
// The answer key (data/answer-key.json) is NEVER loaded into the database and
// the agent never sees it. Only this file reads it, after reviews are saved.
//
// What we measure, in plain words:
//   missed waste  = real waste the judge CLEARED   (the dangerous mistake: money lost)
//   false flags   = legitimate charges the judge FLAGGED (the costly mistake: a vendor wrongly accused)
//   sent to review = the judge said "I can't tell". This is not an error; it is the safe answer.

import "server-only";
import fs from "node:fs";
import path from "node:path";
import { all, getCase, money, one, type AgentRun, type Finding, type FindingRow, parseFinding } from "./db";

type Key = { outcome: "flag" | "clear" | "review"; rules: string[]; reason: string };

export function loadKey(): Record<string, Key> | null {
  const p = path.join(process.cwd(), "data", "answer-key.json");
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf8")).cases;
}

export function judgesWithRuns() {
  return all<{ judge: string; n: number }>("select judge, count(*) n from agent_runs where status = 'completed' group by judge order by judge");
}

export type EvalRow = {
  case_id: string;
  title: string;
  expected: Key["outcome"];
  expected_reason: string;
  got: Finding["outcome"] | null;
  confidence: Finding["confidence"] | null;
  correct: boolean;
  cited_rule: boolean;
  kind: "ok" | "missed_waste" | "false_flag" | "sent_to_review" | "should_review" | "not_run";
  amount: number;
  turns: number | null;
  cost: number | null;
};

export function scoreJudge(judge: string) {
  const key = loadKey();
  if (!key) return null;
  const rows: EvalRow[] = [];
  for (const [caseId, k] of Object.entries(key)) {
    const c = getCase(caseId);
    // Latest finding saved by THIS judge for this case.
    const fr = one<FindingRow & { judge: string }>(
      `select f.*, r.judge from findings f join agent_runs r on r.id = f.run_id
        where f.case_id = ? and r.judge = ? order by f.created_at desc, f.rowid desc limit 1`,
      caseId,
      judge
    );
    const f = fr ? parseFinding(fr) : null;
    const run = f ? one<AgentRun>("select * from agent_runs where id = ?", f.run_id) : null;
    const got = f?.outcome ?? null;
    let kind: EvalRow["kind"] = "ok";
    if (!got) kind = "not_run";
    else if (got !== k.outcome) {
      if (k.outcome === "flag" && got === "clear") kind = "missed_waste";
      else if (k.outcome === "clear" && got === "flag") kind = "false_flag";
      else if (got === "review") kind = "sent_to_review";
      else kind = "should_review";
    }
    rows.push({
      case_id: caseId,
      title: c?.title ?? caseId,
      expected: k.outcome,
      expected_reason: k.reason,
      got,
      confidence: f?.confidence ?? null,
      correct: got === k.outcome,
      cited_rule: !!f && k.rules.length > 0 && k.rules.some((r) => f.rule_ids.includes(r)),
      kind,
      amount: c?.headline_amount ?? 0,
      turns: run?.turns ?? null,
      cost: run?.cost_usd ?? null,
    });
  }
  const done = rows.filter((r) => r.got);
  const n = done.length;
  const pct = (x: number) => (n ? Math.round((x / n) * 100) : 0);
  const byConf = (["high", "medium", "low"] as const).map((conf) => {
    const g = done.filter((r) => r.confidence === conf);
    return { confidence: conf, n: g.length, correct: g.filter((r) => r.correct).length };
  });
  const missed = done.filter((r) => r.kind === "missed_waste");
  const falseFlags = done.filter((r) => r.kind === "false_flag");
  return {
    judge,
    rows,
    n,
    total: rows.length,
    correct: done.filter((r) => r.correct).length,
    accuracy: pct(done.filter((r) => r.correct).length),
    missed: missed.length,
    missedDollars: missed.reduce((s, r) => s + r.amount, 0),
    falseFlags: falseFlags.length,
    falseFlagDollars: falseFlags.reduce((s, r) => s + r.amount, 0),
    sentToReview: done.filter((r) => r.got === "review").length,
    citedRule: done.filter((r) => r.cited_rule).length,
    byConf,
    cost: done.reduce((s, r) => s + (r.cost ?? 0), 0),
    avgTurns: n ? done.reduce((s, r) => s + (r.turns ?? 0), 0) / n : 0,
    isMock: judge === "mock",
  };
}

export { money };
