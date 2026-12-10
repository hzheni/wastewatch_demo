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
      <p className="small"><Link href={isIntake ? "/intake" : "/"}>← Back</Link></p>
      <h1>{c.title}</h1>
      <p className="sub">
        <span className="chip gray">{TYPE_LABEL[c.type]}</span>{" "}
        <span className="chip gray">{isIntake ? "Pre-payment check" : "Audit"}</span> {c.subtitle}
      </p>

      <div className="grid g2">
        <div>
          {/* 1. What the agent concluded */}
          <div className="card">
            <h2>1. What the agent concluded</h2>
            {!finding ? (
              <ReviewButton caseId={c.id} />
            ) : (
              <>
                <div className={`callout ${finding.outcome}`}>
                  <b>{OUTCOME_LABEL[finding.outcome]}</b> · {finding.confidence} confidence<br />
                  {finding.summary}
                </div>
                <h3>Why</h3>
                <ul style={{ margin: "0 0 0 18px", padding: 0 }}>{finding.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
                <h3>Evidence it cited</h3>
                <table className="small">
                  <tbody>{finding.evidence.map((e, i) => <tr key={i}><td style={{ width: 190 }}><b>{e.source}</b></td><td>{e.detail}</td></tr>)}</tbody>
                </table>
                <p className="small muted">Reviewed by <b>{run?.judge}</b>{run?.judge === "mock" ? " (simple rules, not an AI model)" : ""}.</p>
              </>
            )}
          </div>

          {/* 2. How it was checked */}
          <div className="card">
            <h2>2. How the case was checked</h2>
            <p className="how">Each kind of check reads specific data, listed on each card. The cells that triggered a check are highlighted in section 3.</p>
            {groupChecks(c.checks).map((g) => (
              <div className="analysis" key={g.family.id}>
                <div className="head">
                  <b>{g.family.title}</b>
                  <span className={`chip ${g.result === "fail" ? "flag" : g.result === "needs_review" ? "review" : "clear"}`}>{g.result === "fail" ? "Problem found" : g.result === "needs_review" ? "Unclear" : "Nothing found"}</span>
                </div>
                <div className="small muted">{g.family.what} <i>Reads: {g.family.reads}.</i></div>
                {g.checks.map((k) => (
                  <div className="check" key={k.rule_id}>
                    <span className={`st ${k.result}`}>{k.result === "needs_review" ? "unclear" : k.result}</span>
                    <span><b>{k.rule_id}</b> {k.title}<div className="small muted">{k.detail}</div></span>
                  </div>
                ))}
              </div>
            ))}
            {trend && (
              <div className="analysis">
                <div className="head">
                  <b>Trend comparison</b>
                  <span className={`chip ${trend.verdict === "in_line" ? "clear" : "flag"}`}>{trend.verdict === "in_line" ? "In line with the past" : trend.pct > 0 ? "Above the usual" : "Below the usual"}</span>
                </div>
                <div className="small muted">Compares this number with the same measure over the past 12 months. <i>Reads: Monthly spend history.</i></div>
                <p style={{ margin: "8px 0 2px" }}><b>{trend.title}</b></p>
                <TrendChart t={trend} />
                <p className="small" style={{ margin: "6px 0 0" }}>{trend.summary}</p>
                <p className="small muted" style={{ margin: "2px 0 0" }}><b>What to notice:</b> {trend.reading}</p>
              </div>
            )}
            {c.not_checked.length > 0 && (
              <>
                <h3>Code cannot decide these (this is where the agent and the person come in)</h3>
                <ul className="small muted" style={{ margin: "0 0 0 18px", padding: 0 }}>{c.not_checked.map((n, i) => <li key={i}>{n}</li>)}</ul>
              </>
            )}
          </div>

          {/* 3. The data, with pointers */}
          <div className="card">
            <h2>3. The data, with the flagged cells highlighted</h2>
            <p className="how">These are the source spreadsheets the agent read. Orange cells are exactly where a check, or the agent, found the problem. <Link href={`/data?case=${encodeURIComponent(c.id)}`}>Open the full spreadsheets</Link></p>
            {SHEET_ORDER.filter((id) => anchors.some((a) => a.sheet === id)).map((id) => {
              const sheet = loadSheet(id);
              return (
                <div key={id} style={{ marginBottom: 14 }}>
                  <div className="small"><b>{sheet.title}</b> <span className="muted">· {sheet.file} · from the {sheet.source.toLowerCase()}</span></div>
                  <SheetView sheet={sheet} anchors={anchors} only limit={8} caseId={c.id} />
                </div>
              );
            })}
            {anchors.length === 0 && <p className="muted small">No specific cells to point at for this case.</p>}
          </div>

          {/* 4. Where the number comes from */}
          <div className="card">
            <h2>4. Where the dollar amount comes from</h2>
            <p className="how">Computed by code from the cells above. The AI never calculates or changes it.</p>
            <p><b>Method:</b> {c.sizing.method}</p>
            <table>
              <tbody>
                {c.sizing.lines.map((l, i) => (
                  <tr key={i}><td>{l.label}</td><td className="r">{m2(l.amount)}</td></tr>
                ))}
                <tr><td><b>Amount at risk {monthly ? "(per month, recurring)" : "(one time)"}</b></td><td className="r"><b>{m2(c.headline_amount)}</b></td></tr>
                {monthly && <tr><td className="muted">Over 12 months</td><td className="r muted">{m0((c.headline_amount ?? 0) * 12)}</td></tr>}
              </tbody>
            </table>
          </div>

          {/* 5. Documents */}
          {(invoices.some((i) => i.image_file) || clauses.length > 0) && (
            <div className="card">
              <h2>5. The original documents</h2>
              {invoices.some((i) => i.image_file) && (
                <>
                  <p className="how">The invoice images are what the agent looks at, as a person would. Click to enlarge.</p>
                  <div className="grid g3">
                    {invoices.filter((i) => i.image_file).slice(0, 3).map((i) => (
                      <div key={i.id}>
                        <a href={`/api/invoice-image/${i.image_file}`} target="_blank"><img className="inv" src={`/api/invoice-image/${i.image_file}`} alt={`Invoice ${i.invoice_no}`} /></a>
                        <div className="small muted">{i.invoice_no} · {vendorName(i.vendor_id)}{i.legibility !== "clear" ? ` · ${i.legibility.replace("_", " ")}` : ""}</div>
                      </div>
                    ))}
                  </div>
                </>
              )}
              {clauses.length > 0 && (
                <>
                  <h3>Contract clauses on file</h3>
                  {clauses.map((cl, i) => (
                    <p key={i} className="small" style={{ margin: "4px 0" }}><b>{vendorName(cl.vendor_id)} · {cl.heading}.</b> {cl.text}</p>
                  ))}
                </>
              )}
            </div>
          )}

          {/* 5. Trace */}
          {events.length > 0 && (
            <div className="card">
              <details>
                <summary>6. Audit trail: every step the agent took ({events.length})</summary>
                <p className="small muted">Logged by the app, not by the agent. {run && run.cost_usd != null ? `Cost of this review: $${run.cost_usd.toFixed(4)}, ${run.turns} turns.` : ""}</p>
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
            <h2>What happens next</h2>
            {!finding && <p className="muted">Run the agent review first. Nothing can be approved until it has a finding.</p>}

            {finding && !decision && (
              <>
                <p className="small muted" style={{ marginTop: 0 }}>
                  {raiseAnyway
                    ? "The agent thinks this is fine. You can confirm that, or raise it anyway."
                    : isIntake
                    ? "Approving puts this invoice on hold so it is not paid, and sends the note below."
                    : "Approving sends the action below to the owner. Nothing is sent before you click."}
                </p>
                {draft && info && (
                  <form action={decideAction}>
                    <input type="hidden" name="case_id" value={c.id} />
                    <input type="hidden" name="decision" value="approved" />
                    <div className="small"><b>Owner:</b> {info.owner}</div>
                    <div className="small"><b>Where:</b> {info.channel}</div>
                    <div className="small"><b>To:</b> {draft.to}</div>
                    <div className="small"><b>Subject:</b> {draft.subject}</div>
                    <label>Draft message (edit if you like)</label>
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
                <p className="small muted">In a real deployment this updates when the credit or refund posts. Here you record it by hand.</p>
              </form>
            )}

            {isIntake && decision?.decision === "approved" && (
              <form action={releaseInvoiceAction} style={{ marginTop: 10 }}>
                <input type="hidden" name="case_id" value={c.id} />
                <button>Vendor corrected it: release for payment</button>
              </form>
            )}

            {finding && <p className="small muted" style={{ marginTop: 14 }}>The agent has no ability to pay, send, hold, or cancel anything. Only the buttons here do, and only when a person clicks.</p>}
          </div>
        </div>
      </div>
    </>
  );
}
