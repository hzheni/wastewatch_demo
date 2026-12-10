import Link from "next/link";
import { dashboardTotals, listCases } from "@/lib/queries";
import { m0 } from "@/lib/format";
import { OUTCOME_LABEL, TYPE_COLOR, TYPE_LABEL } from "@/lib/labels";
import { RunPanel } from "./controls";

export const dynamic = "force-dynamic";

export default function Dashboard() {
  const t = dashboardTotals();
  const items = listCases("audit");
  const barTotal = Object.values(t.byType).reduce((a, b) => a + b, 0);
  const annual = t.flaggedMonthly * 12 + t.flaggedOneTime;

  return (
    <>
      <h1>Audit: what is leaking money</h1>
      <p className="sub">
        Records scanned: invoices, payments, vehicle and usage data, contracts. The scan finds suspicious items; the agent decides which are real waste; a person approves every action.
      </p>
      <RunPanel mode="audit" />

      {items.length === 0 ? (
        <div className="card">No cases yet. Click <b>1. Scan records</b>.</div>
      ) : (
        <>
          <div className="grid g5" style={{ marginBottom: 16 }}>
            <div className="tile"><div className="l">Waste flagged (first year)</div><div className="n">{m0(annual)}</div><div className="s">{t.flagged} cases the agent flagged</div></div>
            <div className="tile"><div className="l">Recurring, per month</div><div className="n">{m0(t.flaggedMonthly)}</div><div className="s">stops when fixed</div></div>
            <div className="tile"><div className="l">One-time recoverable</div><div className="n">{m0(t.flaggedOneTime)}</div><div className="s">to claim back</div></div>
            <div className="tile"><div className="l">Agent said not waste / unsure</div><div className="n">{t.clear} / {t.review}</div><div className="s">{t.reviewed} of {t.cases} reviewed</div></div>
            <div className="tile"><div className="l">Recovered so far</div><div className="n">{m0(t.recovered)}</div><div className="s">recorded by owners</div></div>
          </div>

          {barTotal > 0 && (
            <div className="card">
              <h2>Where the flagged waste is (first-year value)</h2>
              <div className="bar">
                {Object.entries(t.byType).map(([k, v]) => (
                  <div key={k} style={{ width: `${(v / barTotal) * 100}%`, background: TYPE_COLOR[k] }} title={`${TYPE_LABEL[k]}: ${m0(v)}`} />
                ))}
              </div>
              <div className="legend">
                {Object.entries(t.byType).map(([k, v]) => (
                  <span key={k}><span className="dot" style={{ background: TYPE_COLOR[k] }} />{TYPE_LABEL[k]} {m0(v)}</span>
                ))}
              </div>
              <p className="how">Recurring items are counted for 12 months. Each amount is computed by code from the records; click a case to see how.</p>
            </div>
          )}

          <div className="card">
            <h2>Cases ({items.length})</h2>
            <table>
              <thead><tr><th>Case</th><th>Type</th><th className="r">Amount</th><th>Agent says</th><th>What happened next</th></tr></thead>
              <tbody>
                {items.map(({ c, finding, decision, action }) => (
                  <tr key={c.id}>
                    <td><Link href={`/cases/${c.id}`}><b>{c.title}</b></Link><div className="small muted">{c.subtitle}</div></td>
                    <td><span className="dot" style={{ background: TYPE_COLOR[c.type] }} />{TYPE_LABEL[c.type]}</td>
                    <td className="r">{m0(c.headline_amount)}<div className="small muted">{c.recurrence === "monthly" ? "per month" : "one time"}</div></td>
                    <td>
                      {finding ? (<><span className={`chip ${finding.outcome}`}>{OUTCOME_LABEL[finding.outcome]}</span> <span className="small muted">{finding.confidence} confidence</span></>) : <span className="muted small">not reviewed</span>}
                    </td>
                    <td className="small">
                      {action ? (action.status === "recovered" ? <span className="chip clear">Recovered {m0(action.recovered_amount)}</span> : <span className="chip blue">Sent to {action.owner}</span>)
                        : decision ? <span className="chip gray">{decision.decision === "dismissed" ? "Dismissed" : decision.decision === "needs_info" ? "Needs more info" : "Approved"}</span>
                        : finding ? <span className="muted">Waiting for a person</span> : ""}
                    </td>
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
