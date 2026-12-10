import { NextResponse } from "next/server";
import { scoreJudge } from "@/lib/eval";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const judge = new URL(req.url).searchParams.get("judge") ?? "mock";
  return NextResponse.json(scoreJudge(judge));
}
