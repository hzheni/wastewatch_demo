// Draft messages for the owner to approve.
//
// The live agent writes its own drafts with the draft_action tool. This file
// has two other uses:
//   * the free mock judge uses it to write drafts in the same shape
//   * if an owner overrides the agent and raises a case it cleared (or the
//     agent saved no draft), the app falls back to one of these
//
// A draft is only text. Nothing here sends anything.

import "server-only";
import { money, vendorName, type Case, type Draft } from "./db";

const first = (c: Case) => c.vendor_ids[0] ?? "";

export function buildDraft(c: Case): Draft {
  const vendor = first(c) ? vendorName(first(c)) : "";
  const amount = c.headline_amount != null ? money(c.headline_amount) : "the amount involved";

  switch (c.id.split("-")[0]) {
    case "intake":
      return {
        kind: "ap_hold",
        to: "Accounts Payable (internal), copy to vendor",
        subject: `Payment on hold: ${c.title.replace("Check before paying: ", "")}`,
        body:
          `We are holding payment of this invoice and have not paid it.\n\n` +
          c.checks.filter((k) => k.result === "fail").map((k) => `- ${k.detail}`).join("\n") +
          `\n\nPlease confirm the invoice or send a corrected one. Amount that would have been overpaid: ${amount}.`,
      };
    case "dup":
      return {
        kind: "vendor_dispute",
        to: `${vendor}, accounts receivable`,
        subject: `Duplicate payment on ${c.subtitle?.split(", ")[1] ?? "invoice"}`,
        body:
          `Hello,\n\nOur records show a duplicate payment:\n` +
          c.checks.filter((k) => k.result === "fail").map((k) => `- ${k.detail}`).join("\n") +
          `\n\nPlease refund ${amount} or apply it as a credit memo against our next invoice. Your agreement provides for a refund or credit within 30 days of written notice.\n\nThank you,\nAccounts Payable`,
      };
    case "rate":
      return {
        kind: "vendor_dispute",
        to: `${vendor}, accounts receivable`,
        subject: `Billing above contract rate, ${c.subtitle?.split(", ")[1] ?? ""}`,
        body:
          `Hello,\n\nThis invoice was billed above the rate in our agreement:\n` +
          c.checks.filter((k) => k.result === "fail").map((k) => `- ${k.detail}`).join("\n") +
          `\n\nPlease issue a credit of ${amount} and bill at the contract rate going forward.\n\nThank you,\nAccounts Payable`,
      };
    case "dbl":
      return {
        kind: "vendor_dispute",
        to: "Trackwell Telematics, accounts receivable",
        subject: "Billing after contract termination effective 2026-08-31",
        body:
          `Hello,\n\nOur agreement ended on 2026-08-31 after notice was delivered on 2026-07-28 (clause 8.1), and the same units are now billed by our new provider. Trackwell invoices TW-1026 and TW-1126 were issued after termination.\n\n` +
          `Please stop billing and issue a refund or credit for the amount already paid (${c.sizing.lines.at(-1) ? money(c.sizing.lines.at(-1)!.amount) : amount}).\n\nThank you,\nAccounts Payable`,
      };
    case "ins":
      return {
        kind: "insurer_cancellation",
        to: "Insurance broker",
        subject: `Remove sold vehicles from policy ${c.refs.policies?.[0] ?? ""}`,
        body:
          `Hello,\n\nThe following ${c.refs.units?.length ?? ""} vehicles were sold and should be removed from the policy:\n${(c.refs.units ?? []).join(", ")}.\n\n` +
          `Please cancel coverage effective each vehicle's sale date and refund the unearned premium. The premium on these vehicles is currently ${amount} per month.\n\nThank you,\nRisk and Insurance`,
      };
    case "reg":
      return {
        kind: "fleet_ticket",
        to: "Fleet Operations",
        subject: "Registration renewed on sold trailers",
        body:
          `${c.checks[0]?.detail}\n\nPlease (1) find out why the renewals were processed after the sale, (2) ask the state about a refund or the buyer about reimbursement, and (3) block renewals for vehicles marked sold. Amount: ${amount}.`,
      };
    case "idle":
      return {
        kind: "fleet_ticket",
        to: "Fleet Operations",
        subject: c.title,
        body:
          `${c.checks[0]?.detail}\n\nPlease confirm whether these units are needed. If not, consider returning, subleasing, or redeploying them. Check lease early-termination terms before any decision. Cost while idle: ${amount} per month.`,
      };
    case "fuel":
      return {
        kind: "fleet_ticket",
        to: "Fleet Operations",
        subject: "Fuel purchase larger than the tank",
        body: `${c.checks[0]?.detail}\n\nPlease ask the driver and check whether another vehicle or container was filled with this card. Amount over capacity: ${amount}.`,
      };
    case "read":
      return {
        kind: "vendor_dispute",
        to: `${vendor}, accounts receivable`,
        subject: "Please resend a legible copy of the invoice",
        body: `Hello,\n\nThe copy of ${c.subtitle?.split(", ")[1] ?? "the invoice"} we received is too blurry to read. Please send a clear copy listing each line item so we can check it against our agreement.\n\nThank you,\nAccounts Payable`,
      };
    default:
      return { kind: "fleet_ticket", to: "Fleet Operations", subject: c.title, body: c.checks.map((k) => k.detail).join("\n") };
  }
}
