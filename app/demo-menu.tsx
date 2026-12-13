"use client";

import { useState, useTransition } from "react";
import { resetDemoAction, reviewAllAction, runDetectionAction } from "./actions";
import type { JudgeName } from "@/lib/judge";

const OPTIONS: { id: JudgeName; label: string }[] = [
  { id: "mock", label: "Mock judge (free, no AI)" },
  { id: "claude-haiku-5-5", label: "Claude Haiku (live, ~$0.002/case)" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet (live, ~$0.02/case)" },
];

export default function DemoMenu() {
  const [judge, setJudge] = useState<JudgeName>("mock");
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const run = (fn: () => Promise<void>) => start(async () => { setErr(""); try { await fn(); } catch (e) { setErr(String(e)); } });
  return (
    <details className="demo">
      <summary>Demo controls</summary>
      <div className="demo-panel">
        <label>Agent</label>
        <select value={judge} onChange={(e) => setJudge(e.target.value as JudgeName)}>
          {OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        {judge !== "mock" && <p className="small muted" style={{ margin: "6px 0 0" }}>Live mode uses your API credits.</p>}
        <div className="demo-btns">
          <button disabled={pending} onClick={() => run(() => runDetectionAction())}>1. Scan records</button>
          <button className="primary" disabled={pending} onClick={() => run(async () => { await reviewAllAction(judge, "audit"); await reviewAllAction(judge, "intake"); })}>
            {pending ? "Working..." : "2. Agent reviews all"}
          </button>
          <button disabled={pending} onClick={() => run(() => resetDemoAction())}>Reset demo</button>
        </div>
        {err && <p className="small" style={{ color: "#b00020" }}>{err}</p>}
      </div>
    </details>
  );
}
