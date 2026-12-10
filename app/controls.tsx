"use client";

import { useState, useTransition } from "react";
import { reviewAllAction, reviewOneAction, runDetectionAction, resetDemoAction } from "./actions";
import type { JudgeName } from "@/lib/judge";

const OPTIONS: { id: JudgeName; label: string }[] = [
  { id: "mock", label: "Mock judge (free, no AI)" },
  { id: "claude-haiku-5-5", label: "Claude Haiku (live, ~$0.002/case)" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet (live, ~$0.02/case)" },
];

function useJudge() {
  const [judge, setJudge] = useState<JudgeName>("mock");
  const select = (
    <select value={judge} onChange={(e) => setJudge(e.target.value as JudgeName)} style={{ width: 260 }}>
      {OPTIONS.map((o) => (
        <option key={o.id} value={o.id}>{o.label}</option>
      ))}
    </select>
  );
  return { judge, select };
}

export function RunPanel({ mode }: { mode: "audit" | "intake" }) {
  const { judge, select } = useJudge();
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const run = (fn: () => Promise<void>) => start(async () => { setErr(""); try { await fn(); } catch (e) { setErr(String(e)); } });
  return (
    <div className="card">
      <div className="row">
        <button disabled={pending} onClick={() => run(() => runDetectionAction())}>1. Scan records</button>
        <span className="muted small">then</span>
        {select}
        <button className="primary" disabled={pending} onClick={() => run(() => reviewAllAction(judge, mode))}>
          {pending ? "Working..." : "2. Have the agent review all"}
        </button>
        <span style={{ flex: 1 }} />
        <button disabled={pending} onClick={() => run(() => resetDemoAction())} title="Clears findings, decisions, and actions">Reset demo</button>
      </div>
      {judge !== "mock" && <p className="small muted" style={{ margin: "8px 0 0" }}>Live mode calls the Claude API and uses your credits.</p>}
      {err && <p className="small" style={{ color: "#b00020" }}>{err}</p>}
    </div>
  );
}

export function ReviewButton({ caseId, label = "Have the agent review this" }: { caseId: string; label?: string }) {
  const { judge, select } = useJudge();
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  return (
    <div>
      <div className="row">
        {select}
        <button className="primary" disabled={pending} onClick={() => start(async () => { setErr(""); try { await reviewOneAction(caseId, judge); } catch (e) { setErr(String(e)); } })}>
          {pending ? "Reviewing..." : label}
        </button>
      </div>
      {err && <p className="small" style={{ color: "#b00020" }}>{err}</p>}
    </div>
  );
}
