import Link from "next/link";
import { all, getCase, loadInvoices, vendorName } from "@/lib/db";
import { listCases } from "@/lib/queries";
import { m0, m2 } from "@/lib/format";
import { OUTCOME_LABEL } from "@/lib/labels";
import Sim from "./sim";

export const dynamic = "force-dynamic";

export default function Prevent() {
  const items = listCases("intake");
  const inv = Object.fromEntries(loadInvoices("status in ('pending','held','released')").map((i) => [i.id, i]));
  const atRisk = items.filter((x) => x.finding?.outcome === "flag").reduce((s, x) => s + (x.c.headline_amount ?? 0), 0);

  const c = getCase("idle-D112-box_truck");
  const total = all<{ n: number }>("select count(*) n from vehicles where type = 'box_truck' and depot = 'D112' and status = 'active'")[0]?.n ?? 0;
  const idle = (c?.facts as { units?: number } | undefined)?.units ?? 0;
  const monthly = c?.headline_amount ?? 0;
  const perUnit = idle ? monthly / idle : 0;
  const lease = all<{ l: number }>("select avg(lease_monthly) l from vehicles where type = 'box_truck' and depot = 'D112' and status = 'active'")[0]?.l ?? 0;

  return (
    <>
      <h1>Prevent and simulate</h1>

      <h2 style={{ fontSize: 20, margin: "18px 0 8px" }}>Pre-payment check</h2>
      <p className="sub" style={{ marginBottom: 12 }}>Invoices waiting for payment get the same checks. A person decides whether to pay or hold.</p>
      <div className="grid g3" style={{ marginBottom: 16 }}>
        <div className="tile"><div className="l">Awaiting payment</div><div className="n">{items.length}</div></div>
        <div className="tile"><div className="l">Overpayment to hold</div><div className="n">{m0(atRisk)}</div><div className="s">{items.filter((x) => x.finding?.outcome === "flag").length} invoices</div></div>
        <div className="tile"><div className="l">Held / released</div><div className="n">{items.filter((x) => inv[x.c.invoice_id ?? ""]?.status === "held").length} / {items.filter((x) => inv[x.c.invoice_id ?? ""]?.status === "released").length}</div></div>
      </div>
      <div className="card">
        {items.length === 0 ? <p className="muted" style={{ margin: 0 }}>No invoices yet. Open Demo controls and scan the records.</p> : (
          <table>
            <thead><tr><th>Invoice</th><th>Vendor</th><th className="r">Total</th><th>Agent says</th><th>Payment</th></tr></thead>
            <tbody>
              {items.map(({ c: ic, finding }) => {
                const i = inv[ic.invoice_id ?? ""];
                return (
                  <tr key={ic.id}>
                    <td><Link href={`/cases/${ic.id}`}><b>{i?.invoice_no}</b></Link><div className="small muted">{i?.service_period}</div></td>
                    <td>{ic.vendor_ids[0] ? vendorName(ic.vendor_ids[0]) : ""}</td>
                    <td className="r">{m2(i?.total)}</td>
                    <td>
                      {finding ? (<><span className={`chip ${finding.outcome}`}>{finding.outcome === "flag" ? "Hold" : finding.outcome === "clear" ? "OK to pay" : OUTCOME_LABEL[finding.outcome]}</span><div className="small muted" style={{ maxWidth: 420 }}>{finding.summary}</div></>) : <span className="muted small">not checked yet</span>}
                    </td>
                    <td><span className={`chip ${i?.status === "held" ? "flag" : i?.status === "released" ? "clear" : "gray"}`}>{i?.status === "pending" ? "Waiting" : i?.status}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <h2 style={{ fontSize: 20, margin: "28px 0 8px" }}>Scenarios</h2>
      <p className="sub" style={{ marginBottom: 12 }}>Test what to do about idle trucks before deciding.</p>
      {c ? <Sim totalUnits={total} idleUnits={idle} perUnitMonthly={perUnit} leaseMonthly={lease} /> : <div className="card">Open Demo controls and scan the records first.</div>}
    </>
  );
}
