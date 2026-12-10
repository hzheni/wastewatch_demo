import Link from "next/link";
import { listCases } from "@/lib/queries";
import { loadInvoices, vendorName } from "@/lib/db";
import { m0, m2 } from "@/lib/format";
import { OUTCOME_LABEL } from "@/lib/labels";
import { RunPanel } from "../controls";

export const dynamic = "force-dynamic";

export default function Intake() {
  const items = listCases("intake");
  const inv = Object.fromEntries(loadInvoices("status in ('pending','held','released')").map((i) => [i.id, i]));
  const atRisk = items.filter((x) => x.finding?.outcome === "flag").reduce((s, x) => s + (x.c.headline_amount ?? 0), 0);

  return (
    <>
      <h1>Pre-payment check: stop it before the money leaves</h1>
      <p className="sub">
        The audit finds waste after it is paid. This page catches it first: each invoice waiting for payment gets the same checks, and a person decides whether to pay or hold.
      </p>
      <RunPanel mode="intake" />
      <div className="grid g3" style={{ marginBottom: 16 }}>
        <div className="tile"><div className="l">Invoices waiting for payment</div><div className="n">{items.length}</div></div>
        <div className="tile"><div className="l">Overpayment the agent would hold</div><div className="n">{m0(atRisk)}</div><div className="s">across {items.filter((x) => x.finding?.outcome === "flag").length} invoices</div></div>
        <div className="tile"><div className="l">Held / released by a person</div><div className="n">{items.filter((x) => inv[x.c.invoice_id ?? ""]?.status === "held").length} / {items.filter((x) => inv[x.c.invoice_id ?? ""]?.status === "released").length}</div></div>
      </div>
      <div className="card">
        <table>
          <thead><tr><th>Invoice</th><th>Vendor</th><th className="r">Total</th><th>Agent says</th><th>Payment status</th></tr></thead>
          <tbody>
            {items.map(({ c, finding }) => {
              const i = inv[c.invoice_id ?? ""];
              return (
                <tr key={c.id}>
                  <td><Link href={`/cases/${c.id}`}><b>{i?.invoice_no}</b></Link><div className="small muted">{i?.service_period}</div></td>
                  <td>{c.vendor_ids[0] ? vendorName(c.vendor_ids[0]) : ""}</td>
                  <td className="r">{m2(i?.total)}</td>
                  <td>
                    {finding ? (<><span className={`chip ${finding.outcome}`}>{finding.outcome === "flag" ? "Hold" : finding.outcome === "clear" ? "OK to pay" : OUTCOME_LABEL[finding.outcome]}</span><div className="small muted" style={{ maxWidth: 420 }}>{finding.summary}</div></>) : <span className="muted small">not checked yet</span>}
                  </td>
                  <td>
                    <span className={`chip ${i?.status === "held" ? "flag" : i?.status === "released" ? "clear" : "gray"}`}>{i?.status === "pending" ? "Waiting" : i?.status}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {items.length === 0 && <p className="muted">No pending invoices yet. Click <b>1. Scan records</b>.</p>}
      </div>
    </>
  );
}
