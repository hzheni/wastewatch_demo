import Link from "next/link";
import { judgesWithRuns, scoreJudge } from "@/lib/eval";
import { m0 } from "@/lib/format";
import { OUTCOME_LABEL } from "@/lib/labels";

export const dynamic = "force-dynamic";

export default async function Eval({ searchParams }: { searchParams: Promise<{ judge?: string }> }) {
  const sp = await searchParams;
  const judges = judgesWithRuns();
  const judge = sp.judge ?? judges[0]?.judge ?? "mock";
  const s = scoreJudge(judge);

  return (
    <>
      <h1>How accurate is the agent?</h1>
      <p className="sub">We know the right answer for every demo case (kept in a separate file the agent never sees). This page compares what the agent said with the right answer.</p>
      <div className="row" style={{ marginBottom: 14 }}>
        {judges.length === 0 && <span className="muted">No reviews yet. Run the agent on the Audit page first.</span>}
        {judges.map((j) => <Link key={j.judge} className="btn" href={`/eval?judge=${j.judge}`} style={{ fontWeight: j.judge === judge ? 700 : 400 }}>{j.judge} ({j.n})</Link>)}
      </div>
      {!s || s.n === 0 ? null : (
        <>
          {s.isMock && <div className="callout review" style={{ marginBottom: 14 }}><b>These are mock-judge results.</b> The mock was written by us with the answers in mind, so a high score here says nothing about an AI model. Use a live run for any number you report.</div>}
          <div className="grid g5" style={{ marginBottom: 16 }}>
            <div className="tile"><div className="l">Correct</div><div className="n">{s.correct}/{s.n}</div><div className="s">{s.accuracy}%</div></div>
            <div className="tile"><div className="l">Missed waste</div><div className="n">{s.missed}</div><div className="s">{m0(s.missedDollars)} cleared by mistake</div></div>
            <div className="tile"><div className="l">False flags</div><div className="n">{s.falseFlags}</div><div className="s">{m0(s.falseFlagDollars)} wrongly accused</div></div>
            <div className="tile"><div className="l">Sent to a person</div><div className="n">{s.sentToReview}</div><div className="s">the safe answer when unsure</div></div>
            <div className="tile"><div className="l">Cost / avg turns</div><div className="n">${s.cost.toFixed(3)}</div><div className="s">{s.avgTurns.toFixed(1)} turns per case</div></div>
          </div>
          <div className="card">
            <h2>Does it know when it is unsure?</h2>
            <table>
              <thead><tr><th>Confidence it reported</th><th className="r">Cases</th><th className="r">Correct</th></tr></thead>
              <tbody>{s.byConf.map((b) => <tr key={b.confidence}><td>{b.confidence}</td><td className="r">{b.n}</td><td className="r">{b.n ? `${b.correct} (${Math.round((b.correct / b.n) * 100)}%)` : "-"}</td></tr>)}</tbody>
            </table>
            <p className="how">A good agent is right most of the time when it says "high", and says "low" or "needs a person" when it is guessing. It also cited the right rule on {s.citedRule} of {s.n} cases.</p>
          </div>
          <div className="card">
            <h2>Case by case</h2>
            <table>
              <thead><tr><th>Case</th><th>Right answer</th><th>Agent said</th><th></th></tr></thead>
              <tbody>
                {s.rows.map((r) => (
                  <tr key={r.case_id}>
                    <td><Link href={`/cases/${r.case_id}`}>{r.title}</Link><div className="small muted">{r.expected_reason}</div></td>
                    <td><span className={`chip ${r.expected}`}>{OUTCOME_LABEL[r.expected]}</span></td>
                    <td>{r.got ? <span className={`chip ${r.got}`}>{OUTCOME_LABEL[r.got]}</span> : <span className="muted">not run</span>} <span className="small muted">{r.confidence}</span></td>
                    <td className="small">{r.kind === "ok" ? "✓" : r.kind === "missed_waste" ? <b style={{ color: "#b83c0f" }}>Missed waste</b> : r.kind === "false_flag" ? <b style={{ color: "#a9690a" }}>False flag</b> : r.kind === "sent_to_review" ? "Sent to a person" : r.kind === "should_review" ? "Should have asked a person" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
