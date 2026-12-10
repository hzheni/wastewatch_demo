import { NextResponse } from "next/server";
import { runDetection } from "@/lib/waste-checks";

export const dynamic = "force-dynamic";

export async function POST() {
  return NextResponse.json(runDetection());
}
