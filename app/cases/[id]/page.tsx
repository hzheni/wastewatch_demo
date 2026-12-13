import Link from "next/link";
import { notFound } from "next/navigation";
import { getCaseDetail } from "@/lib/queries";
import { m0, m2 } from "@/lib/format";
import { OUTCOME_LABEL, TYPE_LABEL, ACTION_INFO } from "@/lib/labels";
import { vendorName, type Draft } from "@/lib/db";
import { buildDraft } from "@/lib/drafts";
import { decideAction, recordRecoveryAction, releaseInvoiceAction } from "@/app/actions";
import { ReviewButton } from "@/app/controls";
import { SheetView, TrendChart } from "@/app/sheet-view";
import { agentAnchors, computeAnchors } from "@/lib/anchors";
import { groupChecks } from "@/lib/analyses";
import { loadSheet, SHEET_ORDER } from "@/lib/sheets";
import { getTrend } from "@/lib/trends";

export const dynamic = "force-dynamic";

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = getCaseDetail(decodeURIComponent(id));
  if (!d) notFound();
  const { c, finding, run, events, invoices, clauses, units, decision, action } = d;
  const isIntake = c.mode === "intake";
  const draft: Draft | null = finding ? finding.draft ?? (finding.outcome === "clear" ? null : buildDraft(c)) : null;
  const info = draft ? ACTION_INFO[draft.kind] : null;
  const raiseAnyway = finding?.outcome === "clear";
  const monthly = c.recurrence === "monthly";
  const trend = getTrend(c.id);
  const checkAnchors = computeAnchors(c);
  // Show the agent's own pointers only where they add something the checks did not already say.
  const anchors = [...checkAnchors, ...agentAnchors(finding).filter((a) => !checkAnchors.some((k) => k.sheet === a.sheet && k.row === a.row && k.note === a.note))];

  return (
    <>
      <p className="small"><Link href={isIntake ? "/prevent" : "/"}>← Back</Link></p>
      <h1>{c.title}</h1>
      <p className="sub">
        <span className="chip gray">{TYPE_LABEL[c.type]}</span> {c.subtitle}
      </p>

      <div className="grid g2">
        <div>
          {/* Finding */}
          <div className="card">
            {!finding ? (
              <ReviewButton caseId={c.id} />
            ) : (
              <>
                <div className={`callout ${finding.outcome}`}>
                  <b>{OUTCOME_LABEL[finding.outcome]}</b> · {finding.confidence} confidence<br />
                  {finding.summary}
                </div>
                {finding.reasons.length > 0 && <ul style={{ margin: "12px 0 0 18px", padding: 0 }}>{finding.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>}
                <p className="small muted" style={{ marginBottom: 0 }}>Reviewed by {run?.judge}{run?.judge === "mock" ? " (simple rules, not an AI model)" : ""}.</p>
              </>
            )}
          </div>

          {/* Proof */}
          <div className="card">
            <h2>Proof in the data</h2>
            {trend && (
              <div style={{ marginBottom: 14 }}>
                <div className="proof-title">{trend.title} <span className={`chip ${trend.verdict === "in_line" ? "clear" : "flag"}`}>{trend.verdict === "in_line" ? "In line with the past" : trend.pct > 0 ? "Above the usual" : "Below the usual"}</span></div>
                <TrendChart t={trend} />
                <p className="small" style={{ margin: "6px 0 0" }}>{trend.summary}</p>
              </div>
            )}
            {SHEET_ORDER.filter((sid) => anchors.some((a) => a.sheet === sid)).map((sid) => {
              const sheet = loadSheet(sid);
              return (
                <div key={sid} style={{ marginBottom: 14 }}>
                  <div className="proof-title">{sheet.title}</div>
                  <SheetView sheet={sheet} anchors={anchors} only limit={8} caseId={c.id} />
                </div>
              );
            })}
            {anchors.length === 0 && !trend && <p className="muted small">No specific cells to point at for this case.</p>}
            {anchors.length > 0 && <p className="small" style={{ margin: 0 }}><Link href={`/data?case=${encodeURIComponent(c.id)}`}>Open in the Data tab →</Link></p>}
          </div>

          {/* Amount */}
          <div className="card">
            <h2>Where the amount comes from</h2>
            <p className="small muted" style={{ marginTop: 0 }}>{c.sizing.method} Computed by code, never by the AI.</p>
            <table>
              <tbody>
                {c.sizing.lines.map((l, i) => (
                  <tr key={i}><td>{l.label}</td><td className="r">{m2(l.amount)}</td></tr>
                ))}
                <tr><td><b>At risk {monthly ? "per month" : "one time"}</b></td><td className="r"><b>{m2(c.headline_amount)}</b></td></tr>
                {monthly && <tr><td className="muted">Over 12 months</td><td className="r muted">{m0((c.headline_amount ?? 0) * 12)}</td></tr>}
              </tbody>
            </table>
          </div>

          {/* Details, collapsed */}
          <div className="card">
            <details>
              <summary>Checks run ({c.checks.length})</summary>
              {groupChecks(c.checks).map((g) => (
                <div className="analysis" key={g.family.id} style={{ marginTop: 10 }}>
                  <div className="head">
                    <b>{g.family.title}</b>
                    <span className={`chip ${g.result === "fail" ? "flag" : g.result === "needs_review" ? "review" : "clear"}`}>{g.result === "fail" ? "Problem found" : g.result === "needs_review" ? "Unclear" : "Nothing found"}</span>
                  </div>
                  {g.checks.map((k) => (
                    <div className="check" key={k.rule_id}>
                      <span className={`st ${k.result}`}>{k.result === "needs_review" ? "unclear" : k.result}</span>
                      <span><b>{k.rule_id}</b> {k.title}<div className="small muted">{k.detail}</div></span>
                    </div>
                  ))}
                </div>
              ))}
              {c.not_checked.length > 0 && (
                <>
                  <h3>Left to the agent and a person</h3>
                  <ul className="small muted" style={{ margin: "0 0 0 18px", padding: 0 }}>{c.not_checked.map((n, i) => <li key={i}>{n}</li>)}</ul>
                </>
              )}
            </details>
          </div>

          {(invoices.some((i) => i.image_file) || clauses.length > 0) && (
            <div className="card">
              <details>
                <summary>Original documents</summary>
                {invoices.some((i) => i.image_file) && (
                  <div className="grid g3" style={{ marginTop: 10 }}>
                    {invoices.filter((i) => i.image_file).slice(0, 3).map((i) => (
                      <div key={i.id}>
                        <a href={`/api/invoice-image/${i.image_file}`} target="_blank"><img className="inv" src={`/api/invoice-image/${i.image_file}`} alt={`Invoice ${i.invoice_no}`} /></a>
                        <div className="small muted">{i.invoice_no} · {vendorName(i.vendor_id)}{i.legibility !== "clear" ? ` · ${i.legibility.replace("_", " ")}` : ""}</div>
                      </div>
                    ))}
                  </div>
                )}
                {clauses.length > 0 && (
                  <>
                    <h3>Contract clauses</h3>
                    {clauses.map((cl, i) => (
                      <p key={i} className="small" style={{ margin: "4px 0" }}><b>{vendorName(cl.vendor_id)} · {cl.heading}.</b> {cl.text}</p>
                    ))}
                  </>
                )}
              </details>
            </div>
          )}

          {events.length > 0 && (
            <div className="card">
              <details>
                <summary>Audit trail ({events.length} steps)</summary>
                <p className="small muted">Logged by the app, not by the agent. {run && run.cost_usd != null ? `Cost: $${run.cost_usd.toFixed(4)}, ${run.turns} turns.` : ""}</p>
                {events.map((e) => (
                  <div key={e.id} style={{ marginBottom: 8 }}>
                    <b className="mono">{e.seq}. {e.tool_name}</b>{e.is_error ? " (error)" : ""}
                    <pre>{`in:  ${String(e.input ?? "").slice(0, 400)}\nout: ${String(e.output ?? "").slice(0, 700)}`}</pre>
                  </div>
                ))}
              </details>
            </div>
          )}
        </div>

        {/* RIGHT: what a person can do */}
        <div>
          <div className="card" style={{ position: "sticky", top: 12 }}>
            <h2>Next step</h2>
            {!finding && <p className="muted">Run the agent review first.</p>}

            {finding && !decision && (
              <>
                <p className="small muted" style={{ marginTop: 0 }}>
                  {raiseAnyway ? "The agent thinks this is fine." : isIntake ? "Approving holds this invoice." : "Nothing is sent until you approve."}
                </p>
                {draft && info && (
                  <form action={decideAction}>
                    <input type="hidden" name="case_id" value={c.id} />
                    <input type="hidden" name="decision" value="approved" />
                    <div className="small"><b>Owner:</b> {info.owner}</div>
                    <div className="small"><b>Where:</b> {info.channel}</div>
                    <div className="small"><b>To:</b> {draft.to}</div>
                    <div className="small"><b>Subject:</b> {draft.subject}</div>
                    <label>Message (editable)</label>
                    <textarea name="message" defaultValue={draft.body} />
                    <div style={{ marginTop: 10 }}><button className={raiseAnyway ? "" : "primary"}>{raiseAnyway ? "Raise it anyway" : isIntake ? "Approve: hold payment and send" : `Approve: send to ${info.owner}`}</button></div>
                  </form>
                )}
                <form action={decideAction} style={{ marginTop: 14 }}>
                  <input type="hidden" name="case_id" value={c.id} />
                  <input type="hidden" name="decision" value="dismissed" />
                  <label>{raiseAnyway ? (isIntake ? "Confirm it is fine to pay" : "Confirm no action needed") : "Disagree? Dismiss, with a reason (required)"}</label>
                  <input type="text" name="reason" required minLength={3} placeholder={raiseAnyway ? "Short note, e.g. agreed with the agent" : "Why is this not waste?"} />
                  <div style={{ marginTop: 8 }}><button className={raiseAnyway ? "ok" : ""}>{raiseAnyway && isIntake ? "Release for payment" : "Dismiss"}</button></div>
                </form>
                {!raiseAnyway && (
                  <form action={decideAction} style={{ marginTop: 10 }}>
                    <input type="hidden" name="case_id" value={c.id} />
                    <input type="hidden" name="decision" value="needs_info" />
                    <input type="hidden" name="reason" value="Needs more information" />
                    <button>Need more information</button>
                  </form>
                )}
              </>
            )}

            {decision && (
              <ul className="timeline">
                <li>Detected by code scan</li>
                <li>Reviewed by the agent: {finding ? OUTCOME_LABEL[finding.outcome] : ""}</li>
                <li>
                  {decision.decision === "approved" ? "Approved" : decision.decision === "dismissed" ? "Dismissed" : "Marked as needs more information"} by {decision.decided_by}
                  {decision.reason ? <div className="small muted">Reason: {decision.reason}</div> : null}
                </li>
                {action && (
                  <li>
                    Sent to <b>{action.owner}</b><div className="small muted">{action.channel}<br />Subject: {action.subject}</div>
                  </li>
                )}
                {action && (
                  <li className={action.status === "recovered" ? "" : "todo"}>
                    {action.status === "recovered" ? <>Recovered <b>{m2(action.recovered_amount)}</b></> : "Waiting for the money or the fix"}
                  </li>
                )}
              </ul>
            )}

            {action && action.status === "sent" && (
              <form action={recordRecoveryAction} style={{ marginTop: 10 }}>
                <input type="hidden" name="case_id" value={c.id} />
                <label>{isIntake ? "Amount avoided" : "Record the amount recovered"}</label>
                <input type="number" step="0.01" name="amount" required defaultValue={c.headline_amount ?? 0} />
                <div style={{ marginTop: 8 }}><button className="ok">Mark as recovered</button></div>
                
              </form>
            )}

            {isIntake && decision?.decision === "approved" && (
              <form action={releaseInvoiceAction} style={{ marginTop: 10 }}>
                <input type="hidden" name="case_id" value={c.id} />
                <button>Vendor corrected it: release for payment</button>
              </form>
            )}

            {finding && <p className="small muted" style={{ marginTop: 14 }}>The agent cannot pay, send, hold or cancel. Only these buttons can.</p>}
          </div>
        </div>
      </div>
    </>
  );
}
