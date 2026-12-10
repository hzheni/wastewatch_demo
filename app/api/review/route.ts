import { NextResponse } from "next/server";
import { review, type JudgeName } from "@/lib/judge";

export const dynamic = "force-dynamic";

// POST { caseId, judge }  ->  runs one review. Used by scripts/eval.mjs.
export async function POST(req: Request) {
  const { caseId, judge } = (await req.json()) as { caseId: string; judge: JudgeName };
  try {
    const { runId } = await review(caseId, judge);
    return NextResponse.json({ ok: true, runId });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
