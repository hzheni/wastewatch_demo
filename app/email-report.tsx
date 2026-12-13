"use client";

import { useState, useTransition } from "react";
import { markReportSentAction } from "./actions";

export type ReportItem = { id: string; issue: string; amount: number; monthly: boolean; summary: string | null; ask: string };
export type Report = { owner: string; to: string; items: ReportItem[] };

const m0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

function build(r: Report, picked: ReportItem[]) {
  const once = picked.filter((i) => !i.monthly).reduce((s, i) => s + i.amount, 0);
  const mo = picked.filter((i) => i.monthly).reduce((s, i) => s + i.amount, 0);
  const parts = [once > 0 ? `${m0(once)} one-time` : "", mo > 0 ? `${m0(mo)} a month` : ""].filter(Boolean);
  const subject = `WasteWatch: ${picked.length} item${picked.length === 1 ? "" : "s"} to act on${parts.length ? ` (${parts.join(", ")})` : ""}`;
  const lines = picked.map(
    (i, n) => `${n + 1}. ${i.issue}, ${m0(i.amount)}${i.monthly ? " a month" : ""}\n   Evidence: ${i.summary ?? ""}\n   Ask: ${i.ask}`
  );
  const body = `Hi ${r.owner} team,\n\nWasteWatch found ${picked.length} item${picked.length === 1 ? "" : "s"} for you. Each lists the evidence and what we are asking you to do.\n\n${lines.join("\n\n")}\n\nFull evidence is in WasteWatch, on the Audit page.\n\nThank you`;
  return { subject, body };
}

export default function EmailReport({ reports }: { reports: Report[] }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState(0);
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  const total = reports.reduce((s, r) => s + r.items.length, 0);
  const r = reports[Math.min(tab, Math.max(0, reports.length - 1))];
  const picked = r ? r.items.filter((i) => !off[i.id]) : [];
  const { subject, body } = r ? build(r, picked) : { subject: "", body: "" };

  let href = "";
  if (r) {
    const enc = (b: string) => `mailto:${r.to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(b)}`;
    href = enc(body);
    if (href.length > 1900) href = enc(body.slice(0, 900) + "\n\n[Shortened. Use Copy email for the full text.]");
  }

  return (
    <>
      <button className="cta-btn" disabled={total === 0} onClick={() => { setTab(0); setOpen(true); }}>
        {total === 0 ? "All reports sent" : "Email report to owners"}
      </button>

      {open && r && (
        <div className="modal-bg" onClick={() => setOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <b>Email report</b>
              <button onClick={() => setOpen(false)}>Close</button>
            </div>
            {reports.length > 1 && (
              <div className="tabs" style={{ margin: "12px 20px 0" }}>
                {reports.map((x, i) => (
                  <a key={x.owner} className={i === tab ? "on" : ""} onClick={() => { setTab(i); setCopied(false); }} style={{ cursor: "pointer" }}>{x.owner} ({x.items.length})</a>
                ))}
              </div>
            )}
            <div className="modal-meta">
              <div><span>To</span>{r.to}</div>
              <div><span>Subject</span><b>{subject}</b></div>
            </div>
            <div className="modal-body">
              {r.items.map((i) => (
                <label key={i.id} className="rep-item">
                  <input type="checkbox" checked={!off[i.id]} onChange={() => setOff({ ...off, [i.id]: !off[i.id] })} />
                  <div>
                    <b>{i.issue} · {m0(i.amount)}{i.monthly ? " a month" : ""}</b>
                    <div className="small muted">{i.summary}</div>
                    <div className="small"><b>Ask:</b> {i.ask}</div>
                  </div>
                </label>
              ))}
            </div>
            <div className="modal-foot">
              <a className="btn primary-link" href={href} aria-disabled={picked.length === 0}>Open in my email app</a>
              <button onClick={async () => { await navigator.clipboard.writeText(`To: ${r.to}\nSubject: ${subject}\n\n${body}`); setCopied(true); }}>{copied ? "Copied" : "Copy email"}</button>
              <button className="ok" disabled={pending || picked.length === 0} onClick={() => start(async () => { await markReportSentAction(r.owner, picked.map((i) => i.id)); setOff({}); if (reports.length <= 1) setOpen(false); setTab(0); })}>
                {pending ? "Saving..." : "Mark as sent"}
              </button>
              <span className="small muted" style={{ flex: 1, textAlign: "right" }}>Demo: nothing is sent by WasteWatch itself.</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
