// "Is this out of line with the past?"
// The comparison is done by code. The agent reads the result with get_trend.

import "server-only";
import { all } from "./db";

type Config = { metric: string; title: string; fmt: "usd" | "usd2" | "miles"; reading: string };

// Which history series goes with which case, and what a person should notice.
const CONFIG: Record<string, Config> = {
  "dup-INV-88214": { metric: "interstate_paid", title: "Paid to Interstate Tire & Brake per month", fmt: "usd", reading: "A month with about double the usual payments is a sign of a double payment, though a one-off large job could also do this." },
  "rate-INV-7710": { metric: "keystone_per_tow", title: "Price per tow from Keystone", fmt: "usd2", reading: "The price sat at the contract rate for 11 months, then jumped. No contract change is on record for that month." },
  "rate-INV-NF-2209": { metric: "northline_per_gal", title: "Diesel price per gallon from Northline", fmt: "usd2", reading: "The price stepped up in September, the same month a contract amendment took effect, so an increase is expected. The question is whether its size is allowed." },
  "dbl-telematics": { metric: "telematics_spend", title: "Telematics spend per month (all vendors)", fmt: "usd", reading: "Spend doubled in October with no change in the number of units. Two vendors are billing for the same fleet." },
  "dup-INV-SL-1112": { metric: "summit_lease", title: "Summit lease installment per month", fmt: "usd", reading: "The same amount every month for a year is what a fixed lease looks like. A repeat amount is normal here." },
  "ins-CA-778102": { metric: "ca778102_premium", title: "Premium on policy CA-778102 per month", fmt: "usd", reading: "The premium never fell after 9 of the 15 vehicles were sold. It should have dropped." },
  "idle-D112-box_truck": { metric: "d112_box_miles", title: "Miles per month, the 14 idle box trucks", fmt: "miles", reading: "Use fell steadily for 9 months and has been zero for two. This is a steady decline, not a sudden gap such as a tracker outage." },
};

export type TrendPoint = { month: string; value: number; note: string | null };
export type Trend = {
  metric: string;
  title: string;
  fmt: Config["fmt"];
  points: TrendPoint[];
  latest: TrendPoint;
  priorMean: number;
  pct: number;
  verdict: "in_line" | "above" | "far_above" | "below" | "far_below";
  summary: string;
  reading: string;
};

export const fmtValue = (v: number, f: Config["fmt"]) =>
  f === "miles" ? `${Math.round(v).toLocaleString("en-US")} mi` : f === "usd2" ? `$${v.toFixed(2)}` : `$${Math.round(v).toLocaleString("en-US")}`;

export const hasTrend = (caseId: string) => caseId in CONFIG;

export function getTrend(caseId: string): Trend | null {
  const cfg = CONFIG[caseId];
  if (!cfg) return null;
  const points = all<TrendPoint>("select month, value, note from history where metric = ? order by month", cfg.metric);
  if (points.length < 8) return null;
  const latest = points[points.length - 1];
  const prior = points.slice(-7, -1);
  const priorMean = prior.reduce((s, p) => s + p.value, 0) / prior.length;
  const pct = priorMean === 0 ? (latest.value === 0 ? 0 : 1) : (latest.value - priorMean) / priorMean;
  const abs = Math.abs(pct);
  const verdict: Trend["verdict"] = abs < 0.03 ? "in_line" : pct > 0 ? (abs >= 0.25 ? "far_above" : "above") : abs >= 0.25 ? "far_below" : "below";
  const word = { in_line: "in line with", above: "somewhat above", far_above: "far above", below: "somewhat below", far_below: "far below" }[verdict];
  const summary = `${latest.month}: ${fmtValue(latest.value, cfg.fmt)}, ${word} the usual ${fmtValue(priorMean, cfg.fmt)} of the previous 6 months (${pct >= 0 ? "+" : ""}${Math.round(pct * 100)}%).`;
  return { metric: cfg.metric, title: cfg.title, fmt: cfg.fmt, points, latest, priorMean, pct, verdict, summary, reading: cfg.reading };
}
