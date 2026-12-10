import Link from "next/link";
import { agentAnchors, computeAnchors, type Anchor } from "@/lib/anchors";
import { listCases, getCaseDetail } from "@/lib/queries";
import { loadSheet, sheetCounts, SHEET_ORDER, type SheetId } from "@/lib/sheets";
import { SheetView } from "../sheet-view";

export const dynamic = "force-dynamic";

export default async function DataPage({ searchParams }: { searchParams: Promise<{ sheet?: string; case?: string }> }) {
  const sp = await searchParams;
  const id = (SHEET_ORDER.includes(sp.sheet as SheetId) ? sp.sheet : undefined) as SheetId | undefined;
  const caseId = sp.case;
  const detail = caseId ? getCaseDetail(caseId) : null;

  // With a case selected, show only that case's pointers. Without one, show pointers from every case found so far.
  let anchors: Anchor[] = [];
  if (detail) {
    const byCheck = computeAnchors(detail.c);
    anchors = [...byCheck, ...agentAnchors(detail.finding).filter((a) => !byCheck.some((k) => k.sheet === a.sheet && k.row === a.row && k.note === a.note))];
  }
  const links: Record<string, { caseId: string; title: string }[]> = {};
  if (!detail) {
    for (const { c } of listCases()) {
      for (const a of computeAnchors(c)) {
        anchors.push(a);
        const k = `${a.sheet}:${a.row}`;
        if (!(links[k] ?? []).some((l) => l.caseId === c.id)) links[k] = [...(links[k] ?? []), { caseId: c.id, title: c.title }];
      }
    }
  }

  const counts = sheetCounts();
  const firstWithPointers = id ?? counts.find((s) => anchors.some((a) => a.sheet === s.id))?.id ?? "invoices";
  const sheet = loadSheet(firstWithPointers);
  const first = anchors.find((a) => a.sheet === sheet.id);
  const q = (s: string) => `/data?sheet=${s}${caseId ? `&case=${encodeURIComponent(caseId)}` : ""}`;

  return (
    <>
      <h1>The data the agent starts from</h1>
      <p className="sub">
        Companies already keep this information in spreadsheets and system exports. WasteWatch reads these files and never needs anything new typed in. In this demo the data is made up, but the shape is what a real accounts-payable, fleet, insurance and fuel-card export looks like.
      </p>

      {detail && (
        <div className="callout" style={{ marginBottom: 14 }}>
          Showing where <b>{detail.c.title}</b> points in the data. Orange cells are the ones that triggered a check. <Link href="/data">Show all cases</Link> · <Link href={`/cases/${detail.c.id}`}>Back to the case</Link>
        </div>
      )}
      {!detail && anchors.length === 0 && <div className="callout review" style={{ marginBottom: 14 }}>No pointers yet. Run <b>1. Scan records</b> on the Audit page and flagged cells will be highlighted here.</div>}

      <div className="tabs">
        {counts.map((s) => (
          <Link key={s.id} href={q(s.id)} className={s.id === sheet.id ? "on" : ""}>
            {s.title} ({s.n}){anchors.some((a) => a.sheet === s.id) ? " ●" : ""}
          </Link>
        ))}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div>
            <h2 style={{ margin: 0 }}>{sheet.title}</h2>
            <div className="small muted">{sheet.file} · exported from: {sheet.source} · {sheet.rows.length} rows</div>
          </div>
          <div className="row">
            {first && <a className="btn" href={`#row-${sheet.id}-${first.row.replace(/[^A-Za-z0-9]/g, "_")}`}>Jump to first flagged row</a>}
            <a className="btn" href={`/api/export/${sheet.id}`}>Download CSV</a>
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <SheetView sheet={sheet} anchors={anchors} caseId={caseId} anchorLinks={detail ? undefined : links} />
        </div>
        <p className="how">● in a tab means that spreadsheet has highlighted cells.</p>
      </div>
    </>
  );
}
