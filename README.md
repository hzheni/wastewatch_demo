# WasteWatch

An AI audit agent for a fleet company's operating spend. It finds waste (duplicate payments, overbilling, idle trucks, costs on sold vehicles), works out how much, and tells a person what to do about it. **The agent only advises. A person approves every action.**

Course project: DS5230 P4, Agentic AI for the Workplace. Everything here uses made-up data for a fictional company.

## Run it (about 3 minutes, no API key, no cost)

Needs Node 20.9 or newer.

```bash
npm install
npm run setup     # creates the fake company data and the database
npm run dev       # open http://localhost:3000
```

On the Audit page: click **1. Scan records**, then **2. Have the agent review all**. Open any case.

On the **Data** page: see the proof. These are the spreadsheets the agent reads (invoices, payments, fleet records, and more). Orange cells are the exact spots where it found a problem.

## What each screen answers

| Question | Where |
|---|---|
| Where does the data come from? | **Data** tab: the source spreadsheets (invoice lines, payments, fleet, insurance, registrations, fuel card, contract rates, 12-month history), with CSV download. Cells that triggered a check are highlighted. |
| Where do the numbers come from? | Case page, section 4: every dollar amount is added up by code from invoices and payments, shown line by line. |
| How does the agent check things? | Case page, section 2: duplicate check, price anomaly check, overlap check, utilization check, retired-asset check, and a trend comparison against the past 12 months. Section 3 highlights the exact cells each one found. |
| What documents go in, what comes out? | Case page, sections 3 and 5: spreadsheets, invoice images, contract clauses. Output: a finding plus a draft message. |
| How do I take action? | Case page, right side: owner, where it happens, the draft message (editable), Approve or Dismiss. Then a status trail: sent, recovered. |
| How do we stop it happening? | **Pre-payment check**: the same checks run on invoices that are not yet paid, and a person can hold one before the money leaves. |
| What could we do about idle trucks? | **Scenarios**: return or sell N trucks; see savings, one-time cost, peak-demand risk. |
| Can we trust it? | **How accurate is it?**: scores against an answer key the agent never sees. Counts missed waste and false flags. |

## How it works

```
records (invoices, payments, vehicles, contracts)
   -> code checks find suspicious items and size them   (lib/waste-checks.ts)
   -> the agent judges each: flag / clear / needs a person (lib/agent.ts)
   -> a person approves, dismisses (reason required), or asks for more
   -> only then does anything happen (app/actions.ts)
```

- **Code does the math.** The agent cannot change a dollar amount.
- **The checks are deliberately eager**, so some of what they raise is not waste (a fixed monthly lease, an allowed fuel surcharge, seasonal standby trucks). Telling these apart from real waste is the agent's job.
- **The agent has seven tools: read, search, check, draft, save.** None can pay, hold, send, or cancel. (`lib/tool-impl.ts`)
- **Every tool call is logged** (the audit trail on each case page).
- **The answer key is kept out of the database** (`data/answer-key.json`, read only by `lib/eval.ts`).

## Mock judge vs real agent

By default a **mock judge** reviews the cases. It is plain if-statements, not an AI model, so you can build, test, and record the demo for free. It is labeled on every page.

> Mock results are not evidence about an AI model. We wrote the mock knowing the answers. Do not report its score as accuracy.

To use the real agent:

1. Put your key in `.env.local`: `ANTHROPIC_API_KEY=sk-ant-...` (copy `.env.local.example`).
2. Choose **Claude Haiku** or **Claude Sonnet** in the dropdown.

Cost: about $0.002 per case with Haiku, $0.02 with Sonnet. A full run of 17 cases is roughly $0.04 and $0.35.

## Measuring the agent

```bash
npm run dev                                   # one terminal
npm run eval                                  # mock (free)
npm run eval -- --judge claude-haiku-5-5
npm run eval -- --judge claude-sonnet-5-5 --repeat 3
```

Reports accuracy, **missed waste** (real waste cleared: money lost), **false flags** (legitimate charges flagged: vendor wrongly accused), cases sent to a person, accuracy by confidence, cost, and turns.

## The demo company

104 vehicles, 11 vendors, 18 invoices (with images), 17 planted cases:

- 7 real waste: 2 duplicate payments, a rate over the contract, 14 idle box trucks, insurance on 9 sold units, registration on 6 sold trailers, telematics billed by two vendors
- 4 look like waste but are not: a fixed monthly lease, an allowed fuel surcharge, reefer trailers on seasonal standby, a legitimate recurring invoice
- 3 that need a person: a fuel purchase bigger than the tank, trucks with a broken tracker, a blurry invoice
- 4 pending invoices for the pre-payment check (2 should be held)

## Limits

- Data is synthetic and small. Real invoices are messier.
- Payments, emails, and tickets are simulated. Approving records the action; it sends nothing.
- Scenario inputs (sale price, fee, rental cost) are placeholders.
- The demo has 17 cases, so one extra mistake moves accuracy by about 6 points. Treat scores as a sanity check, not a benchmark.

## Files

`app/` pages and the only code that acts (`actions.ts`) · `lib/waste-checks.ts` code checks · `lib/agent.ts` real agent · `lib/mock-judge.ts` free stand-in · `lib/tool-impl.ts` what the tools do · `lib/eval.ts` scoring · `scripts/make-data.mjs` builds the fake company · `db/schema.sql`
