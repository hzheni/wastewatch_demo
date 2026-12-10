// THE LIVE AGENT. This calls a real Claude model and costs money.
//
// It is only loaded when someone picks "Haiku" or "Sonnet" in the app
// (lib/judge.ts imports this file on demand). Needs ANTHROPIC_API_KEY in .env.local.
//
// What the agent CAN do: read the case, read the documents (including pictures
// of invoices), search the contract text, read the code's check results,
// look at related history, draft a message, and save one finding.
//
// What it CANNOT do: pay, hold, dispute, cancel, send, or change any record.
// Those tools do not exist. `tools: []` removes every built-in tool (no shell,
// no files, no web), and only the eight tools below are allowed.

import "server-only";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createSdkMcpServer, query, tool } from "@anthropic-ai/claude-agent-sdk";
import { db, getCase } from "./db";
import {
  logToolEvent,
  newToolState,
  toolDraftAction,
  toolFindRelated,
  toolGetCase,
  toolGetDocuments,
  toolGetTrend,
  toolRunChecks,
  toolSaveFinding,
  toolSearchContracts,
} from "./tool-impl";

export type LiveModel = "claude-haiku-5-5" | "claude-sonnet-5-5";

const SYSTEM_PROMPT = `You are a careful audit assistant for the finance and operations team of a fleet company.
You review ONE case at a time: something that looks like wasted money (a duplicate payment, an overcharge, an idle vehicle, a charge for a sold vehicle).

Your job is to give the human owner a clear recommendation. You do not take any action yourself.

How to work:
1. Call get_case, then get_documents (it includes pictures of invoices), then run_checks, then get_trend to compare with past months.
2. The checks were run by code and are deliberately eager: some cases they raise are NOT waste. Your job is to judge which. Read the contract with search_contracts and the history with find_related whenever the explanation could be legitimate (a fixed monthly lease, an allowed surcharge, seasonal standby, a tracker outage, a new vendor).
3. All dollar amounts come from code. Quote them exactly. Never calculate or change an amount.
4. Decide one outcome:
   - "flag": this is waste, and the evidence is clear.
   - "clear": there is a legitimate explanation. Say what it is.
   - "review": you cannot tell, or the document is unreadable. When in doubt, choose "review". Do not guess.
5. Set confidence to high, medium, or low honestly.
6. If the outcome is "flag" or "review", call draft_action once with a short, polite, specific message to the right party. It is only a draft. A human decides whether it is sent.
7. Finish by calling save_finding exactly once. In "summary" write 1-2 plain sentences a busy accountant can read. Every reason must be backed by an evidence item that names its source (a check id, an invoice number, a contract clause). Where you can, point at the exact cell: set table (invoices, payments, fleet, insurance, registrations, fuel, rates or history), row (the row key shown in the documents, e.g. a payment id, a unit number, or INVOICEID:LINE) and column.
Never invent a fact. Only use what the tools returned.`;

const ok = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });

export async function runLiveJudge(caseId: string, model: LiveModel): Promise<{ runId: string }> {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is not set. Add it to .env.local, or use the mock judge.");
  }
  const c = getCase(caseId);
  if (!c) throw new Error(`Case ${caseId} not found`);

  const runId = randomUUID();
  db.prepare("insert into agent_runs (id, case_id, judge) values (?, ?, ?)").run(runId, caseId, model);

  const state = newToolState();
  let seq = 0;
  const logged = async <T,>(name: string, input: unknown, fn: () => T) => {
    try {
      const out = fn();
      logToolEvent(runId, ++seq, name, input, out);
      return out;
    } catch (e) {
      logToolEvent(runId, ++seq, name, input, String(e), true);
      throw e;
    }
  };

  const server = createSdkMcpServer({
    name: "waste",
    version: "1.0.0",
    tools: [
      tool("get_case", "Get the case you are reviewing: what was detected, the amount (computed by code), and how it was sized.", {}, async () =>
        ok(await logged("get_case", {}, () => toolGetCase(caseId)))
      ),
      tool("get_documents", "Get the records behind the case (invoices, payments, vehicle and usage rows) and pictures of the invoices.", {}, async () => {
        const docs = await logged("get_documents", {}, () => toolGetDocuments(caseId));
        const images = docs.images.map((i) => ({
          type: "image" as const,
          data: fs.readFileSync(i.file).toString("base64"),
          mimeType: "image/png",
        }));
        return { content: [{ type: "text" as const, text: JSON.stringify(docs.text, null, 2) }, ...images] };
      }),
      tool("search_contracts", "Search the contract clauses of the vendors in this case.", { query: z.string() }, async ({ query: q }) =>
        ok(await logged("search_contracts", { query: q }, () => toolSearchContracts(caseId, q)))
      ),
      tool("run_checks", "Get the results of the code's rule checks and the list of things the code could not decide.", {}, async () =>
        ok(await logged("run_checks", {}, () => toolRunChecks(caseId)))
      ),
      tool("get_trend", "Compare this case's number with the same measure over the past 12 months (computed by code). Marks real-world events such as contract changes.", {}, async () =>
        ok(await logged("get_trend", {}, () => toolGetTrend(caseId)))
      ),
      tool("find_related", "Get this vendor's invoice history and any other cases for the vendor.", {}, async () =>
        ok(await logged("find_related", {}, () => toolFindRelated(caseId)))
      ),
      tool(
        "draft_action",
        "Draft the message that would be sent if the owner approves. It is NOT sent. Use for flag or review outcomes.",
        {
          kind: z.enum(["vendor_dispute", "insurer_cancellation", "fleet_ticket", "ap_hold"]),
          to: z.string(),
          subject: z.string(),
          body: z.string(),
        },
        async (d) => ok(await logged("draft_action", d, () => toolDraftAction(state, d)))
      ),
      tool(
        "save_finding",
        "Save your recommendation. Call exactly once, last.",
        {
          outcome: z.enum(["flag", "clear", "review"]),
          confidence: z.enum(["high", "medium", "low"]),
          summary: z.string(),
          reasons: z.array(z.string()),
          evidence: z.array(
            z.object({
              source: z.string(),
              detail: z.string(),
              // Optional: point at the exact cell. table is one of invoices, payments, fleet, insurance, registrations, fuel, rates, history.
              table: z.string().optional(),
              row: z.string().optional(),
              column: z.string().optional(),
            })
          ),
          rule_ids: z.array(z.string()),
        },
        async (f) => ok(await logged("save_finding", f, () => toolSaveFinding(state, caseId, runId, f)))
      ),
    ],
  });

  try {
    let turns = 0;
    let cost = 0;
    let inTok = 0;
    let outTok = 0;
    for await (const msg of query({
      prompt: `Review case ${caseId}.`,
      options: {
        model,
        systemPrompt: SYSTEM_PROMPT,
        tools: [],
        mcpServers: { waste: server },
        allowedTools: ["mcp__waste__*"],
        permissionMode: "dontAsk",
        settingSources: [],
        persistSession: false,
        maxTurns: 15,
        maxBudgetUsd: 0.5,
      },
    })) {
      if (msg.type === "result") {
        turns = msg.num_turns ?? 0;
        cost = msg.total_cost_usd ?? 0;
        inTok = msg.usage?.input_tokens ?? 0;
        outTok = msg.usage?.output_tokens ?? 0;
      }
    }
    if (!state.findingId) throw new Error("The agent finished without saving a finding.");
    db.prepare(
      "update agent_runs set status='completed', finished_at=datetime('now'), turns=?, input_tokens=?, output_tokens=?, cost_usd=? where id=?"
    ).run(turns, inTok, outTok, cost, runId);
  } catch (e) {
    db.prepare("update agent_runs set status='failed', finished_at=datetime('now'), error=? where id=?").run(String(e), runId);
    throw e;
  }
  return { runId };
}
