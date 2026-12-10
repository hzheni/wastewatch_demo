import type { Metadata } from "next";
import Link from "next/link";
import { one } from "@/lib/db";
import "./globals.css";

export const metadata: Metadata = { title: "WasteWatch", description: "AI audit agent that finds, sizes, and helps stop waste in fleet operating spend" };
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const last = one<{ judge: string }>("select judge from agent_runs order by started_at desc, rowid desc limit 1");
  const live = last && last.judge !== "mock";
  return (
    <html lang="en">
      <body>
        <nav className="top">
          <span className="brand">WasteWatch</span>
          <Link href="/data">Data</Link>
          <Link href="/">Audit</Link>
          <Link href="/intake">Pre-payment check</Link>
          <Link href="/scenarios">Scenarios</Link>
          <Link href="/eval">How accurate is it?</Link>
        </nav>
        <div className={`banner ${live ? "live" : ""}`}>
          {live
            ? `Live agent: findings come from ${last.judge}. All dollar amounts are still computed by code.`
            : "MOCK JUDGE: no AI model has been called. Findings come from simple rules so the app can be tested for free. Pick Haiku or Sonnet to use the real agent."}
        </div>
        <main>{children}</main>
      </body>
    </html>
  );
}
