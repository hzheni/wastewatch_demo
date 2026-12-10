import { all, getCase } from "@/lib/db";
import Sim from "./sim";

export const dynamic = "force-dynamic";

export default function Scenarios() {
  const c = getCase("idle-D112-box_truck");
  const total = all<{ n: number }>("select count(*) n from vehicles where type = 'box_truck' and depot = 'D112' and status = 'active'")[0]?.n ?? 0;
  const idle = (c?.facts as { units?: number } | undefined)?.units ?? 0;
  const monthly = c?.headline_amount ?? 0;
  const perUnit = idle ? monthly / idle : 0;
  const lease = all<{ l: number }>("select avg(lease_monthly) l from vehicles where type = 'box_truck' and depot = 'D112' and status = 'active'")[0]?.l ?? 0;

  return (
    <>
      <h1>Scenarios: what if we act on it?</h1>
      <p className="sub">Finding waste is half the job. This tests what to do about idle trucks before anyone decides. Try different numbers and see the savings, the one-time costs, and the risk.</p>
      {c ? <Sim totalUnits={total} idleUnits={idle} perUnitMonthly={perUnit} leaseMonthly={lease} /> : <div className="card">Run the scan on the Audit page first.</div>}
    </>
  );
}
