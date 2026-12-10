// Creates the database and fills it with the demo data.
//
//   npm run db:setup
//
// WARNING: this deletes data/waste.db first. Run it whenever you want a fresh
// demo database. (npm run setup runs make-data first, then this.)
//
// It does two things:
//   1. Runs db/schema.sql to create the tables.
//   2. Loads data/demo-fleet.json into them.
//
// Note what is NOT loaded: data/answer-key.json. The correct answers never
// reach the database the agent reads from.

import { readFile, rm, access } from "node:fs/promises";
import Database from "better-sqlite3";

const url = (p) => new URL(`../${p}`, import.meta.url);
try {
  await access(url("data/demo-fleet.json"));
} catch {
  console.error("data/demo-fleet.json is missing. Run: npm run make-data");
  process.exit(1);
}

const dbPath = url("data/waste.db").pathname;
for (const suffix of ["", "-wal", "-shm"]) await rm(dbPath + suffix, { force: true });

const db = new Database(dbPath);
db.pragma("foreign_keys = ON");
db.exec(await readFile(url("db/schema.sql"), "utf8"));

const fleet = JSON.parse(await readFile(url("data/demo-fleet.json"), "utf8"));

// A tiny helper: insert many rows into one table inside one transaction.
function load(table, rows, columns) {
  const stmt = db.prepare(`insert into ${table} (${columns.join(", ")}) values (${columns.map((c) => "@" + c).join(", ")})`);
  db.transaction(() => {
    for (const row of rows) stmt.run(Object.fromEntries(columns.map((c) => [c, row[c] ?? null])));
  })();
  console.log(`  ${table.padEnd(18)} ${rows.length}`);
}

console.log("Loading demo data ...");
load("vendors", fleet.vendors, ["id", "name", "category"]);
load("contracts", fleet.contracts, ["id", "vendor_id", "title", "surcharge_trigger", "surcharge_max"]);
load(
  "contract_clauses",
  fleet.contracts.flatMap((c) => c.clauses.map(([heading, text]) => ({ contract_id: c.id, vendor_id: c.vendor_id, heading, text }))),
  ["contract_id", "vendor_id", "heading", "text"]
);
load(
  "rate_cards",
  fleet.contracts.flatMap((c) => c.rates.map(([service_code, unit, cap_amount]) => ({ contract_id: c.id, service_code, unit, cap_amount }))),
  ["contract_id", "service_code", "unit", "cap_amount"]
);
load(
  "invoices",
  fleet.invoices.map((i) => ({ ...i, lines: JSON.stringify(i.lines) })),
  ["id", "vendor_id", "invoice_no", "po", "invoice_date", "service_period", "total", "lines", "notes", "status", "image_file", "legibility"]
);
load("payments", fleet.payments, ["invoice_id", "paid_on", "reference", "amount"]);
load("vehicles", fleet.vehicles, ["unit", "type", "depot", "depot_name", "status", "sold_date", "lease_monthly", "insurance_monthly", "tank_capacity_gal", "standby_note"]);
load("usage", fleet.usage, ["unit", "last_activity", "miles_60d", "reservations_next_30d", "telematics_outage_days"]);
load("insurance_policies", fleet.insurance, ["policy_no", "unit", "monthly_premium", "active", "cancelled_on"]);
load("registrations", fleet.registrations, ["unit", "renewed_on", "amount"]);
load("fuel_txns", fleet.fuel, ["id", "card_last4", "unit", "txn_date", "gallons", "price_per_gal", "amount"]);
load("history", fleet.history, ["metric", "month", "value", "note"]);

db.close();
console.log("\nDone. The demo database is ready: data/waste.db");
