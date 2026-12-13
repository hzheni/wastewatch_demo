"use client";

import { useState } from "react";
import { m0 } from "@/lib/format";

// All the math is here, in plain code. No AI model is involved in any number.
export default function Sim({ totalUnits, idleUnits, perUnitMonthly, leaseMonthly }: { totalUnits: number; idleUnits: number; perUnitMonthly: number; leaseMonthly: number }) {
  const [n, setN] = useState(Math.min(8, idleUnits));
  const [feeMonths, setFeeMonths] = useState(2);
  const [salePrice, setSalePrice] = useState(6000);
  const [uplift, setUplift] = useState(25);
  const [rentCost, setRentCost] = useState(2200);
  const [peakMonths, setPeakMonths] = useState(2);

  const inUse = totalUnits - idleUnits;
  const needed = Math.ceil(inUse * (1 + uplift / 100)); // trucks needed at peak
  const remaining = totalUnits - n;
  const shortfall = Math.max(0, needed - remaining);
  const monthlySavings = n * perUnitMonthly;
  const peakRentalCost = shortfall * rentCost * peakMonths;

  const options = [
    { name: "Return leased trucks early", oneTime: n * leaseMonthly * feeMonths, how: `Early-termination fee of ${feeMonths} months of lease per truck` },
    { name: "Sell trucks", oneTime: -n * salePrice, how: `Net sale proceeds of ${m0(salePrice)} per truck (a gain, shown as a negative cost)` },
  ].map((o) => {
    const year1 = monthlySavings * 12 - o.oneTime - peakRentalCost;
    return { ...o, year1, payback: o.oneTime > 0 && monthlySavings > 0 ? Math.ceil(o.oneTime / monthlySavings) : 0 };
  });

  const risk = shortfall === 0 ? "ok" : shortfall <= 2 ? "watch" : "high";

  return (
    <>
      <div className="grid g2">
        <div className="card">
          <h2>How many idle trucks to remove?</h2>
          <p className="small muted">Depot D112 has {totalUnits} box trucks. {idleUnits} have had no use for at least 85 days. {inUse} are in use.</p>
          <input type="range" min={0} max={idleUnits} value={n} onChange={(e) => setN(Number(e.target.value))} style={{ width: "100%" }} />
          <div style={{ fontSize: 28, fontWeight: 700 }}>{n} trucks</div>
          <div className="grid g3">
            <div><label>Early-termination fee (months of lease)</label><input type="number" value={feeMonths} min={0} step={0.5} onChange={(e) => setFeeMonths(Number(e.target.value))} /></div>
            <div><label>Sale price per truck ($)</label><input type="number" value={salePrice} min={0} step={500} onChange={(e) => setSalePrice(Number(e.target.value))} /></div>
            <div><label>Peak demand above today's use (%)</label><input type="number" value={uplift} min={0} step={5} onChange={(e) => setUplift(Number(e.target.value))} /></div>
            <div><label>Rent a truck, $ per month</label><input type="number" value={rentCost} min={0} step={100} onChange={(e) => setRentCost(Number(e.target.value))} /></div>
            <div><label>Peak months per year</label><input type="number" value={peakMonths} min={0} max={12} onChange={(e) => setPeakMonths(Number(e.target.value))} /></div>
          </div>
          <p className="small muted">The assumptions in the boxes are placeholders. Replace them with your contract terms and market prices.</p>
        </div>

        <div className="card">
          <h2>Result</h2>
          <div className="tile" style={{ marginBottom: 10 }}><div className="l">Savings per month</div><div className="n">{m0(monthlySavings)}</div><div className="s">{n} trucks × {m0(perUnitMonthly)} (lease + insurance each)</div></div>
          <div className={`callout ${risk === "ok" ? "clear" : risk === "watch" ? "review" : "flag"}`}>
            <b>Peak-demand risk: {risk === "ok" ? "low" : risk === "watch" ? "watch" : "high"}</b><br />
            Peak need is about {needed} trucks ({inUse} in use + {uplift}%). After removing {n}, you would have {remaining}.{" "}
            {shortfall > 0 ? `Short by ${shortfall}: renting costs about ${m0(peakRentalCost)} a year.` : "No shortfall."}
          </div>
        </div>
      </div>

      <div className="card">
        <h2>Compare the options for {n} trucks</h2>
        <table>
          <thead><tr><th>Option</th><th className="r">One-time cost</th><th className="r">Savings per month</th><th className="r">Payback</th><th className="r">First-year net</th></tr></thead>
          <tbody>
            {options.map((o) => (
              <tr key={o.name}>
                <td><b>{o.name}</b><div className="small muted">{o.how}</div></td>
                <td className="r">{o.oneTime < 0 ? `+${m0(-o.oneTime)} gain` : m0(o.oneTime)}</td>
                <td className="r">{m0(monthlySavings)}</td>
                <td className="r">{o.payback ? `${o.payback} months` : "immediate"}</td>
                <td className="r"><b>{m0(o.year1)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="how">First-year net = 12 months of savings − one-time cost − peak rental cost. The reefer trailers at depot D207 are not offered here: the agent cleared them as seasonal standby for the holiday peak.</p>
      </div>
    </>
  );
}
