import { loadSheet, SHEET_ORDER, toCsv, type SheetId } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ sheet: string }> }) {
  const { sheet } = await ctx.params;
  if (!SHEET_ORDER.includes(sheet as SheetId)) return new Response("Not found", { status: 404 });
  const s = loadSheet(sheet as SheetId);
  return new Response(toCsv(s), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${s.file}"` } });
}
