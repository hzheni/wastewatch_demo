import type { Metadata } from "next";
import Link from "next/link";
import { one } from "@/lib/db";
import DemoMenu from "./demo-menu";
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
          <Link href="/">Audit</Link>
          <Link href="/data">Data</Link>
          <Link href="/prevent">Prevent and simulate</Link>
          <Link href="/eval">Accuracy</Link>
          <span style={{ flex: 1 }} />
          <DemoMenu />
        </nav>
        <div className={`banner ${live ? "live" : ""}`}>
          {live
            ? `Live agent: findings come from ${last.judge}. Dollar amounts are computed by code.`
            : "Mock judge: no AI model is called. Findings come from simple rules. Choose Haiku or Sonnet in Demo controls for the live agent."}
        </div>
        <main>{children}</main>
      </body>
    </html>
  );
}
