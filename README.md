# WasteWatch

An AI audit agent for a fleet company's operating spend. It finds waste (duplicate payments, overbilling, idle trucks, costs on sold vehicles), works out how much, and tells a person what to do about it. **The agent only advises. A person approves every action.**

Course project: DS5230 P4, Agentic AI for the Workplace.

## Run it

Needs Node 20.9 or newer. No API key needed.

    npm install
    npm run setup      # creates the fake company data and database
    npm run dev        # open http://localhost:3000

In the app, open **Demo controls** (top right), click **1. Scan records**, then **2. Agent reviews all**.

## Where to find things

| Question | Where |
|---|---|
| What waste was found, and how much? | **Audit** tab: the total, and cases grouped by what needs action. |
| How do I act on it? | **Audit** tab: **Email report to owners** sends each team its cases. Or open a case and use **Next step** (edit the message, approve or dismiss). |
| Where does the data come from? | **Data** tab: the source spreadsheets (invoices, payments, fleet, insurance, registrations, fuel, contract rates, 12-month history). Download as CSV. |
| What is the proof for a case? | Case page, **Proof in the data**: a trend chart and the exact spreadsheet cells that triggered the flag. |
| Where does the dollar amount come from? | Case page, **Where the amount comes from**: every figure is added up by code, line by line. |
| How was it checked? | Case page, **Checks run**: duplicate, price, overlap, utilization, retired-asset, and trend checks. |
| How do we stop it before it happens? | **Prevent and simulate**: unpaid invoices get the same checks, and a person can hold one before it is paid. |
| What if we sell or return idle trucks? | **Prevent and simulate**: shows savings, one-time cost, and peak-demand risk. |
| Can we trust it? | **Accuracy** tab: scored against an answer key the agent never sees. |

## How it works

1. Code checks the records and calculates every dollar amount.
2. The agent judges each case: flag, clear, or needs a person.
3. A person approves, dismisses (with a reason), or asks for more information.
4. Only then does anything happen (`app/actions.ts`).

Safety rules:
- **Code does the math.** The agent cannot change an amount.
- **The agent has no power to act.** It can read, search, check, and draft. It cannot pay, hold, send, or cancel.
- **The checks are deliberately eager.** Some of what they raise is not waste (a fixed lease, an allowed fuel surcharge, seasonal standby trucks). Telling these apart is the agent's job.
- **Every step is logged.** See the Audit trail on each case page.
- **The answer key is kept out of the database.** Only the scoring script reads it.

## Mock vs. live agent

By default a free **mock judge** reviews cases. It is plain rules, not AI, so you can test and record without cost. It is labeled on every page.

> Mock results are not evidence about an AI model. We wrote the mock knowing the answers. Never report its score as accuracy.

To use the real agent, create a file named `.env.local` in the project folder containing:

    ANTHROPIC_API_KEY=your-key-here

Never commit this file (it is already in `.gitignore`). Restart `npm run dev`, then choose **Claude Haiku** in Demo controls. A full run of 17 cases costs about $0.04.

## Measuring accuracy

    npm run dev                                         # in one terminal
    npm run eval -- --judge claude-haiku-5-5 --repeat 3

The report shows:
- accuracy
- **missed waste** (real waste the agent cleared, which is money lost)
- **false flags** (legitimate charges flagged, which wrongly accuses a vendor)
- cases sent to a person, plus cost and turns

## The demo company

104 vehicles, 11 vendors, 18 invoices (with images), 17 test cases:
- **7 real waste:** 2 duplicate payments, a rate above the contract, 14 idle box trucks, insurance on 9 sold units, registration on 6 sold trailers, telematics billed by two vendors
- **4 that look like waste but are not:** a fixed monthly lease, an allowed fuel surcharge, reefer trailers on seasonal standby, a legitimate recurring invoice
- **3 that need a person:** a fuel purchase larger than the tank, trucks with a broken tracker, a blurry invoice
- **4 unpaid invoices** for the pre-payment check (2 should be held)

## Limits

- The data is synthetic and small. Real invoices are messier.
- Emails, holds, and tickets are simulated. Approving records the action and sends nothing.
- Scenario inputs (sale price, fees, rental cost) are placeholders.
- With 17 cases, one mistake moves accuracy about 6 points. Treat scores as a sanity check, not a benchmark.

## Code map

`app/` pages and `actions.ts` (the only code that acts) · `lib/waste-checks.ts` code checks · `lib/agent.ts` live agent · `lib/mock-judge.ts` free judge · `lib/queue.ts` Audit page grouping · `lib/tool-impl.ts` what the agent's tools do · `lib/eval.ts` scoring · `scripts/make-data.mjs` fake data · `db/schema.sql`
