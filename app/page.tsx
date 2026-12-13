import Link from "next/link";
import { buildQueue, ownerReports, type QRow } from "@/lib/queue";
import { listCases } from "@/lib/queries";
import { m0 } from "@/lib/format";
import EmailReport from "./email-report";
import { RunPanel } from "./controls";

export const dynamic = "force-dynamic";

function Row({ r, kind }: { r: QRow; kind: "action" | "review" | "none" }) {
  const label =
    r.state === "recovered" ? `Recovered ${m0(r.recovered)}` : r.state === "sent" ? "Sent ✓" : r.state === "needs_info" ? "Needs info" : r.state === "dismissed" ? "Dismissed" : "Review";
  const cls = r.state === "sent" || r.state === "recovered" ? "done" : r.state === "open" && kind === "action" ? "primary-look" : "";
  return (
    <Link href={`/cases/${r.id}`} className={`qrow ${kind === "review" ? "review" : kind === "none" ? "muted-row" : ""}`}>
      {kind === "action" && <div className="q-amt">{m0(r.amount)}<small>{r.monthly ? "per month" : "one-time"}</small></div>}
      <div className="q-issue">{r.issue}</div>
      {kind === "action" && <div className="q-owner">{r.owner}</div>}
      {kind === "action" && <div className="q-conf">{r.confidence}</div>}
      <div className="q-act"><span className={`qbtn ${cls}`}>{label}</span></div>
    </Link>
  );
}

export default function Dashboard() {
  const q = buildQueue();
  const intake = listCases("intake");

  if (q.rows.length === 0) {
    return (
      <>
        <h1>Audit</h1>
        <div className="card">
          <p style={{ marginTop: 0 }}>No cases yet. Scan the records, then have the agent review them.</p>
          <RunPanel mode="audit" />
        </div>
      </>
    );
  }

  const monthly = q.action.filter((r) => r.monthly).reduce((s, r) => s + r.amount, 0);
  const once = q.action.filter((r) => !r.monthly).reduce((s, r) => s + r.amount, 0);
  const annual = monthly * 12 + once;
  const sent = q.action.filter((r) => r.state === "sent" || r.state === "recovered").length;
  const reports = ownerReports(q.action);
  const flaggedIntake = intake.filter((x) => x.finding?.outcome === "flag");

  return (
    <>
      <div className="hero-row">
        <div className="hero">
          <div className="l">Estimated first-year waste</div>
          <div className="n">{m0(annual)}</div>
          <div className="s">{m0(monthly)} per month recurring · {m0(once)} one-time · {q.action.length} cases</div>
          {q.action.length > 0 && (
            <div className="progress">
              <div className="track"><div className="fill" style={{ width: `${(sent / q.action.length) * 100}%` }} /></div>
              <span>{sent} of {q.action.length} actioned</span>
            </div>
          )}
        </div>
        <div className="cta">
          <EmailReport reports={reports.map((r) => ({ owner: r.owner, to: r.to, items: r.items.map(({ id, issue, amount, monthly, summary, ask }) => ({ id, issue, amount, monthly, summary, ask })) }))} />
          <div className="owners">
            {reports.map((r) => <div key={r.owner}><span>{r.owner}</span><span>{r.items.length} {r.items.length === 1 ? "case" : "cases"}</span></div>)}
          </div>
          <div className="small"><a href="#queue">Review one by one ↓</a></div>
        </div>
      </div>

      <div className="section" id="queue">
        <h2 className="group-title">Action required <span>({q.action.length})</span></h2>
        {q.action.length === 0 ? <p className="muted small">Nothing to act on.</p> : (
          <>
            <div className="qhead"><div style={{ width: 120 }}>Amount</div><div style={{ flex: 1 }}>Issue</div><div style={{ width: 150 }}>Owner</div><div style={{ width: 80 }}>Confidence</div><div style={{ width: 140 }} /></div>
            {q.action.map((r) => <Row key={r.id} r={r} kind="action" />)}
          </>
        )}
      </div>

      {q.review.length > 0 && (
        <div className="section">
          <h2 className="group-title">Needs review <span>({q.review.length})</span></h2>
          {q.review.map((r) => <Row key={r.id} r={r} kind="review" />)}
        </div>
      )}

      {q.unreviewed.length > 0 && (
        <div className="section">
          <h2 className="group-title">Not reviewed yet <span>({q.unreviewed.length})</span></h2>
          <p className="small muted" style={{ marginTop: 0 }}>Open Demo controls and choose "Agent reviews all", or open a case.</p>
          {q.unreviewed.map((r) => <Row key={r.id} r={r} kind="review" />)}
        </div>
      )}

      {q.none.length > 0 && (
        <div className="section">
          <details className="strip">
            <summary>No action needed ({q.none.length})<span>View</span></summary>
            {q.none.map((r) => <Row key={r.id} r={r} kind="none" />)}
          </details>
        </div>
      )}

      {intake.length > 0 && (
        <div className="banner-card">
          <div style={{ flex: 1 }}>
            <b>Pre-payment check</b> · {intake.length} invoices awaiting payment{flaggedIntake.length > 0 ? `, ${flaggedIntake.length} flagged (${m0(flaggedIntake.reduce((s, x) => s + (x.c.headline_amount ?? 0), 0))})` : ""}
          </div>
          <Link href="/prevent" className="btn-outline">Check invoices →</Link>
        </div>
      )}
    </>
  );
}
