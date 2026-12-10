-- Database schema for the WasteWatch demo (SQLite).
--
-- Run it with:  npm run setup      (or just: npm run db:setup)
--
-- WARNING: db-setup deletes the database file first, so running it again
-- gives you a clean demo. Handy for a demo, dangerous anywhere else.
--
-- Three groups of tables:
--
--   1. The company's fleet records (read-only to the agent):
--        vendors, contracts, contract_clauses, rate_cards, invoices, payments,
--        vehicles, usage, insurance_policies, registrations, fuel_txns
--
--   2. Work items the app creates from those records:
--        cases             one thing worth a look (found by regular code)
--
--   3. What the agent and the people did about each case:
--        agent_runs, tool_events, findings    <- written by the AGENT (advice only)
--        decisions, actions                   <- written by APP CODE after a person clicks
--
-- Notice the split: the agent can write agent_runs, tool_events, and findings.
-- Only regular app code, after an owner clicks a button, writes decisions or
-- actions, or changes an invoice's payment status.

-- ---------------------------------------------------------------------------
-- 1. Fleet records
-- ---------------------------------------------------------------------------
create table vendors (
  id        text primary key,
  name      text not null,
  category  text not null              -- maintenance, fuel, towing, lease, parts, telematics
);

create table contracts (
  id                 text primary key,
  vendor_id          text not null references vendors (id),
  title              text not null,
  surcharge_trigger  real,             -- used ONLY by the mock judge, never shown to the agent
  surcharge_max      real
);

-- The contract text. The agent reads these through the search_contracts tool.
create table contract_clauses (
  id           integer primary key autoincrement,
  contract_id  text not null references contracts (id),
  vendor_id    text not null references vendors (id),
  heading      text not null,
  text         text not null
);

-- Numbers that regular code checks (the "cap" is the most the vendor may bill).
create table rate_cards (
  contract_id  text not null references contracts (id),
  service_code text not null,          -- e.g. 'standard_tow', 'diesel'
  unit         text not null,          -- 'tow', 'gal', 'unit', ...
  cap_amount   real not null,
  primary key (contract_id, service_code)
);

create table invoices (
  id              text primary key,
  vendor_id       text not null references vendors (id),
  invoice_no      text not null,
  po              text,
  invoice_date    text not null,       -- YYYY-MM-DD
  service_period  text not null,       -- e.g. 'Oct 2026'
  total           real not null,       -- as entered by accounts payable
  lines           text not null,       -- JSON: [{description, service_code, qty, unit_price, amount, unit_ids, service_date}]
  notes           text,
  status          text not null check (status in ('paid', 'pending', 'held', 'released')),
  image_file      text,                -- file name in data/invoices/
  legibility      text not null default 'clear' check (legibility in ('clear', 'partly_readable', 'unreadable'))
);
create index invoices_vendor_idx on invoices (vendor_id);

create table payments (
  id          integer primary key autoincrement,
  invoice_id  text not null references invoices (id),
  paid_on     text not null,
  reference   text not null,           -- e.g. 'ACH #20931'
  amount      real not null
);

create table vehicles (
  unit             text primary key,
  type             text not null,      -- box_truck, reefer_trailer, dry_van, tractor
  depot            text not null,      -- e.g. 'D112'
  depot_name       text not null,
  status           text not null check (status in ('active', 'sold')),
  sold_date        text,
  lease_monthly    real not null default 0,
  insurance_monthly real not null default 0,
  tank_capacity_gal real,
  standby_note     text                -- e.g. seasonal standby; read by the agent
);

create table usage (
  unit                  text primary key references vehicles (unit),
  last_activity         text,
  miles_60d             integer not null,
  reservations_next_30d integer not null default 0,
  telematics_outage_days integer not null default 0   -- days with no signal in the last 60
);

create table insurance_policies (
  id           integer primary key autoincrement,
  policy_no    text not null,
  unit         text not null references vehicles (unit),
  monthly_premium real not null,
  active       integer not null,
  cancelled_on text
);

create table registrations (
  id         integer primary key autoincrement,
  unit       text not null references vehicles (unit),
  renewed_on text not null,
  amount     real not null
);

create table fuel_txns (
  id          text primary key,
  card_last4  text not null,
  unit        text not null references vehicles (unit),
  txn_date    text not null,
  gallons     real not null,
  price_per_gal real not null,
  amount      real not null
);

-- ---------------------------------------------------------------------------
-- 2. Cases: things worth a look, found by regular code (lib/waste-checks.ts)
-- ---------------------------------------------------------------------------
create table cases (
  id            text primary key,      -- readable on purpose, e.g. 'dup-INV-88214'
  mode          text not null check (mode in ('audit', 'intake')),
  type          text not null,         -- duplicate_charge, rate_variance, unused_asset, ...
  title         text not null,
  subtitle      text,
  vendor_ids    text not null,         -- JSON list
  depot         text,
  invoice_id    text,                  -- for intake cases: the invoice being checked
  headline_amount real,                -- dollars; computed by code, never by the model
  recurrence    text not null check (recurrence in ('one_time', 'monthly')),
  sizing        text not null,         -- JSON: how the amount was worked out
  checks        text not null,         -- JSON: results of the code checks
  not_checked   text not null,         -- JSON: what code could NOT decide (left for judgment)
  refs          text not null,         -- JSON: which invoices, units, policies are involved
  facts         text not null,         -- JSON: extra numbers the checks found
  detected_at   text not null default (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- 3. The agent's work and the people's decisions
-- ---------------------------------------------------------------------------
-- One row each time the agent (or the mock judge) reviews a case. Keeping runs
-- separate from cases lets us review the same case with different models and
-- compare them.
create table agent_runs (
  id             text primary key,
  case_id        text not null references cases (id),
  judge          text not null,        -- 'mock', 'claude-haiku-5-5', 'claude-sonnet-5-5'
  status         text not null default 'running' check (status in ('running', 'completed', 'failed')),
  started_at     text not null default (datetime('now')),
  finished_at    text,
  turns          integer,
  input_tokens   integer,
  output_tokens  integer,
  cost_usd       real,
  error          text
);
create index agent_runs_case_idx on agent_runs (case_id);

-- The audit trail: one row for every tool call the agent made.
create table tool_events (
  id         integer primary key autoincrement,
  run_id     text not null references agent_runs (id),
  seq        integer not null,
  tool_name  text not null,
  input      text,
  output     text,
  is_error   integer not null default 0
);

-- What the agent suggests. Written ONLY by the agent's save_finding tool.
-- Nothing here pays, holds, disputes, or cancels anything.
create table findings (
  id          text primary key,
  run_id      text not null references agent_runs (id),
  case_id     text not null references cases (id),
  outcome     text not null check (outcome in ('flag', 'clear', 'review')),
  confidence  text not null check (confidence in ('high', 'medium', 'low')),
  summary     text not null,
  reasons     text not null,           -- JSON list of short reasons
  evidence    text not null,           -- JSON list of {source, detail}
  rule_ids    text not null,           -- JSON list, e.g. ["DUP-01"]
  draft       text,                    -- JSON: {kind, to, subject, body}. A draft only.
  created_at  text not null default (datetime('now'))
);
create index findings_case_idx on findings (case_id);

-- What the person decided. Written ONLY by app code when an owner clicks.
create table decisions (
  id          integer primary key autoincrement,
  case_id     text not null references cases (id),
  finding_id  text references findings (id),
  decision    text not null check (decision in ('approved', 'dismissed', 'needs_info')),
  reason      text,
  decided_by  text not null,
  decided_at  text not null default (datetime('now'))
);

-- What happens after an owner approves. In this demo nothing is really sent:
-- the message is saved here and shown on the case page.
create table actions (
  id               integer primary key autoincrement,
  case_id          text not null references cases (id),
  kind             text not null,      -- vendor_dispute, insurer_cancellation, fleet_ticket, ap_hold
  owner            text not null,      -- who does the work
  channel          text not null,      -- where the work happens
  subject          text,
  message          text not null,
  status           text not null check (status in ('sent', 'recovered')),
  sent_at          text not null default (datetime('now')),
  recovered_amount real,
  recovered_at     text
);


-- Past monthly values, for "is this out of line with the past?" comparisons.
create table history (
  metric text not null,   -- e.g. 'keystone_per_tow'
  month  text not null,   -- 'YYYY-MM'
  value  real not null,
  note   text,            -- real-world events only (a contract change, a sale)
  primary key (metric, month)
);
