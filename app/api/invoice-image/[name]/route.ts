import fs from "node:fs";
import path from "node:path";
import { INVOICE_DIR } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  // Only plain file names ending in .png. No folders, no "..".
  if (!/^[A-Za-z0-9._-]+\.png$/.test(name)) return new Response("Not found", { status: 404 });
  const file = path.join(INVOICE_DIR, name);
  if (!fs.existsSync(file)) return new Response("Not found", { status: 404 });
  return new Response(fs.readFileSync(file), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
}
