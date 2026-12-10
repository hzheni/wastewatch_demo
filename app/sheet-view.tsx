import Link from "next/link";
import type { Anchor } from "@/lib/anchors";
import type { Cell, Sheet } from "@/lib/sheets";
import type { Trend } from "@/lib/trends";
import { fmtValue } from "@/lib/trends";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const MONEY = new Set(["amount", "monthly_premium", "cap_amount", "lease_monthly", "insurance_monthly"]);

function show(col: string, v: Cell): string {
  if (v == null || v === "") return "";
  if (typeof v !== "number") return String(v);
  if (MONEY.has(col)) return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (col === "value") return v.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
  if (col === "unit_price" || col === "price_per_gal") return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
  return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

// A spreadsheet-style grid. Cells the agent or a check pointed at are highlighted,
// and the last column says why. Pass only=true to show just the pointed-at rows.
export function SheetView({
  sheet, anchors, only = false, limit, caseId, anchorLinks,
}: {
  sheet: Sheet;
  anchors: Anchor[];
  only?: boolean;
  limit?: number;
  caseId?: string;
  anchorLinks?: Record<string, { caseId: string; title: string }[]>;
}) {
  const byRow = new Map<string, Anchor[]>();
  for (const a of anchors.filter((x) => x.sheet === sheet.id)) byRow.set(a.row, [...(byRow.get(a.row) ?? []), a]);
  let rows = only ? sheet.rows.filter((r) => byRow.has(r.key)) : sheet.rows;
  const total = rows.length;
  if (limit && rows.length > limit) rows = rows.slice(0, limit);
  const hasPointers = byRow.size > 0 || !!anchorLinks;
  // In the compact case view, bring the highlighted columns next to the row label so they are visible without scrolling.
  const hitAll = new Set([...byRow.values()].flatMap((as) => as.flatMap((a) => a.columns)));
  const cols = only ? [sheet.columns[0], ...sheet.columns.slice(1).filter((c) => hitAll.has(c)), ...sheet.columns.slice(1).filter((c) => !hitAll.has(c))].filter((c, i, a) => a.indexOf(c) === i) : sheet.columns;

  return (
    <div className="sheet-wrap">
      <table className="sheet">
        <thead>
          <tr className="letters"><th />{cols.map((c, i) => <th key={c}>{LETTERS[i]}</th>)}{hasPointers && <th />}</tr>
          <tr><th />{cols.map((c) => <th key={c} className={sheet.numeric.includes(c) ? "r" : ""}>{c}</th>)}{hasPointers && <th>◀ pointer</th>}</tr>
        </thead>
        <tbody>
          {rows.map((r, n) => {
            const as = byRow.get(r.key) ?? [];
            const hitCols = new Set(as.flatMap((a) => a.columns));
            const links = anchorLinks?.[`${sheet.id}:${r.key}`];
            return (
              <tr key={r.key} id={`row-${sheet.id}-${r.key.replace(/[^A-Za-z0-9]/g, "_")}`} className={as.length ? "hl" : ""}>
                <td className="rn">{only ? n + 1 : sheet.rows.indexOf(r) + 1}</td>
                {cols.map((c) => (
                  <td key={c} className={`${sheet.numeric.includes(c) ? "r" : ""} ${hitCols.has(c) ? "hit" : ""}`}>{show(c, r.cells[c] ?? null)}</td>
                ))}
                {hasPointers && (
                  <td className="ptr">
                    {links
                      ? links.map((l) => <div key={l.caseId} style={{ whiteSpace: "nowrap" }}>◀ <Link href={`/cases/${l.caseId}`}>{l.title}</Link></div>)
                      : as.map((a, i) => (
                          <div key={i}><span className={`chip ${a.by === "agent" ? "blue" : "flag"}`}>{a.by === "agent" ? "agent" : a.rule_id}</span> {a.note}</div>
                        ))}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {limit && total > limit && (
        <div className="small muted" style={{ padding: "6px 10px" }}>
          {total - limit} more row{total - limit > 1 ? "s" : ""} not shown.{" "}
          <Link href={`/data?sheet=${sheet.id}${caseId ? `&case=${encodeURIComponent(caseId)}` : ""}`}>Open the full spreadsheet</Link>
        </div>
      )}
    </div>
  );
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function TrendChart({ t }: { t: Trend }) {
  const W = 640, H = 230, L = 58, R = 16, T = 16, B = 40;
  const vals = t.points.map((p) => p.value);
  const mn = Math.min(...vals), mx = Math.max(...vals);
  let lo = 0, hi = mx * 1.12 || 1;
  if (mx > 0 && (mx - mn) / mx < 0.2) { const pad = mx - mn || mx * 0.05; lo = mn - pad * 1.5; hi = mx + pad * 0.7; }
  const x = (i: number) => L + (i * (W - L - R)) / (t.points.length - 1);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const line = t.points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const events = t.points.map((p, i) => ({ p, i })).filter((e) => e.p.note);
  const last = t.points.length - 1;
  const ticks = [lo, (lo + hi) / 2, hi];
  const bad = t.verdict !== "in_line";

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={t.title} style={{ maxWidth: 680 }}>
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--line)" />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{fmtValue(v, t.fmt)}</text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={y(t.priorMean)} y2={y(t.priorMean)} stroke="var(--muted)" strokeDasharray="4 4" />
        <text x={W - R} y={y(t.priorMean) - 5} textAnchor="end" fontSize="11" fill="var(--muted)">usual (previous 6 months)</text>
        <path d={line} fill="none" stroke="var(--blue)" strokeWidth="2" />
        {t.points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.value)} r={i === last ? 6 : 3} fill={i === last ? (bad ? "var(--rust)" : "var(--green)") : "var(--blue)"} />)}
        {events.map((e, n) => (
          <g key={e.i}>
            <line x1={x(e.i)} x2={x(e.i)} y1={T} y2={H - B} stroke="var(--amber)" strokeDasharray="2 3" />
            <circle cx={x(e.i)} cy={T + 2} r="8" fill="var(--amber)" />
            <text x={x(e.i)} y={T + 6} textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">{n + 1}</text>
          </g>
        ))}
        {t.points.map((p, i) => (i % 2 === last % 2 ? <text key={i} x={x(i)} y={H - B + 16} textAnchor="middle" fontSize="11" fill="var(--muted)">{MON[Number(p.month.slice(5)) - 1]} {p.month.slice(2, 4)}</text> : null))}
        <text x={x(last) - 8} y={y(t.latest.value) - 12} textAnchor="end" fontSize="12" fontWeight="700" fill={bad ? "var(--rust)" : "var(--green)"}>{fmtValue(t.latest.value, t.fmt)}</text>
      </svg>
      {events.length > 0 && (
        <ol className="small muted" style={{ margin: "4px 0 0 18px", padding: 0 }}>
          {events.map((e) => <li key={e.i}><b>{e.p.month}:</b> {e.p.note}</li>)}
        </ol>
      )}
    </div>
  );
}
