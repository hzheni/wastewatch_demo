// Makes all the fake data for the demo.
//
//   npm run make-data
//
// It writes three things:
//   data/demo-fleet.json   the company's records: vendors, contracts, invoices,
//                          payments, vehicles, usage, insurance, fuel ...
//   data/invoices/*.png    a picture of every invoice (drawn as SVG, saved as PNG
//                          by the `sharp` library), so the agent has real
//                          documents to read
//   data/answer-key.json   the correct answer for every case. It is NEVER loaded
//                          into the database, so the agent cannot see it.
//
// Everything is made up. The numbers are chosen so the waste is easy to
// check by hand:
//   * 14 idle box trucks x ($1,180 lease + $95 insurance) = $17,850 a month
//   * 9 sold trucks still insured at $214 each = $1,926 a month
//   * 22 tows billed $299.50 against a $185 cap = $2,519 over the contract
// The data also has DECOYS: charges that look like waste to a simple rule but
// are legitimate once you read the contract or the vehicle notes. Those decoys
// are what the language model is for.

import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";

const AS_OF = "2026-12-09";
const r2 = (n) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Vendors and contracts
// ---------------------------------------------------------------------------
const vendors = [
  { id: "V-INT", name: "Interstate Tire & Brake", category: "maintenance" },
  { id: "V-GLF", name: "Great Lakes Mobile Fueling", category: "fuel" },
  { id: "V-KEY", name: "Keystone Roadside Services", category: "towing" },
  { id: "V-SUM", name: "Summit Truck Leasing", category: "lease" },
  { id: "V-NFC", name: "Northline Fuel Card", category: "fuel" },
  { id: "V-MBS", name: "Metro Brake Supply", category: "parts" },
  { id: "V-MSF", name: "Mid-State Fleet Service", category: "maintenance" },
  { id: "V-RTC", name: "Ridgeline Truck Care", category: "maintenance" },
  { id: "V-TWL", name: "Trackwell Telematics", category: "telematics" },
  { id: "V-FSE", name: "FleetSense", category: "telematics" },
  { id: "V-RRT", name: "Rapid Recovery Towing", category: "towing" },
];

const contracts = [
  {
    id: "C-INT", vendor_id: "V-INT", title: "Maintenance services agreement",
    clauses: [
      ["5.2 Payment terms", "Invoices are payable net 30 from the invoice date. Each invoice number may be paid once. If an invoice is paid more than once, the vendor will issue a refund or a credit memo within 30 days of written notice."],
      ["2.1 Tires and brake work", "Tires, brake pads, and shop fees are billed at the prices on the quote attached to each purchase order."],
    ],
    rates: [],
  },
  {
    id: "C-GLF", vendor_id: "V-GLF", title: "Mobile fueling service agreement",
    clauses: [
      ["3.1 Fueling visits", "Mobile fueling visits are billed at $480.00 per visit. One invoice is issued per monthly service period and covers every visit in that period."],
    ],
    rates: [["fueling_visit", "visit", 480]],
  },
  {
    id: "C-KEY", vendor_id: "V-KEY", title: "Roadside and towing agreement",
    clauses: [
      ["3.1 Standard tow", "A standard tow within 50 road miles is billed at a flat $185.00 per tow. The flat rate includes hookup, mileage, and after-hours calls. No other surcharges apply to standard tows."],
      ["3.4 Heavy-duty recovery", "Heavy-duty recovery and winching are billed hourly at $240.00 per hour with a two-hour minimum."],
      ["9.1 Invoicing", "Each invoice must reference the purchase order and list every tow by date and unit."],
    ],
    rates: [["standard_tow", "tow", 185]],
  },
  {
    id: "C-SUM", vendor_id: "V-SUM", title: "Master lease agreement",
    clauses: [
      ["2.1 Lease installments", "The lessee pays a fixed monthly installment of $9,400.00 for the master lease of 25 tractors. One invoice is issued per calendar month, due on the first."],
    ],
    rates: [["lease_installment", "month", 9400]],
  },
  {
    id: "C-NFC", vendor_id: "V-NFC", title: "Fuel card program agreement", surcharge_trigger: 4.0, surcharge_max: 0.18,
    clauses: [
      ["4.1 Pricing", "Diesel is billed at the contract base price of $3.62 per gallon."],
      ["7.2 Fuel surcharge (Amendment 2, effective 2026-09-01)", "When the DOE national average diesel index exceeds $4.00 per gallon for the invoice period, the vendor may add a surcharge of up to $0.18 per gallon. The invoice must state the index value for the period."],
    ],
    rates: [["diesel", "gal", 3.62]],
  },
  {
    id: "C-MBS", vendor_id: "V-MBS", title: "Parts supply agreement",
    clauses: [
      ["1.2 Parts pricing", "Parts are billed at the prices on the purchase order. Each invoice number is unique and may be paid once."],
    ],
    rates: [],
  },
  {
    id: "C-MSF", vendor_id: "V-MSF", title: "Preventive maintenance agreement",
    clauses: [
      ["2.0 B-service", "A B-service preventive maintenance visit is billed at a flat $389.40 per unit."],
    ],
    rates: [["b_service", "unit", 389.4]],
  },
  {
    id: "C-RTC", vendor_id: "V-RTC", title: "Preventive maintenance agreement",
    clauses: [
      ["2.0 B-service", "A B-service preventive maintenance visit is billed at a flat $389.40 per unit."],
    ],
    rates: [["b_service", "unit", 389.4]],
  },
  {
    id: "C-TWL", vendor_id: "V-TWL", title: "Telematics service agreement (legacy)",
    clauses: [
      ["1.3 Pricing", "Telematics service is billed at $32.00 per unit per month."],
      ["8.1 Termination", "Either party may terminate with 30 days written notice. Notice of migration to another provider was delivered on 2026-07-28. Service and billing for all units end on 2026-08-31."],
    ],
    rates: [["telematics", "unit", 32]],
  },
  {
    id: "C-FSE", vendor_id: "V-FSE", title: "Telematics service agreement (current)",
    clauses: [
      ["1.1 Pricing", "Telematics service is billed at $32.00 per unit per month, effective 2026-09-01, for the migrated fleet."],
    ],
    rates: [["telematics", "unit", 32]],
  },
  {
    id: "C-RRT", vendor_id: "V-RRT", title: "Roadside recovery agreement",
    clauses: [
      ["2.1 Standard tow", "A standard tow is billed at a flat $185.00 per tow. Winching and recovery are billed hourly."],
    ],
    rates: [["standard_tow", "tow", 185]],
  },
];

// ---------------------------------------------------------------------------
// Vehicles, usage, insurance, registrations
// ---------------------------------------------------------------------------
const DEPOTS = {
  D112: "Richmond, VA",
  D207: "Harrisburg, PA",
  D305: "Columbus, OH",
  D410: "Atlanta, GA",
};
const vehicles = [];
const usage = [];
const insurance = [];
const registrations = [];

function addVehicle(v, use) {
  const row = {
    unit: v.unit,
    type: v.type,
    depot: v.depot,
    depot_name: DEPOTS[v.depot],
    status: v.status ?? "active",
    sold_date: v.sold_date ?? null,
    lease_monthly: v.lease ?? 0,
    insurance_monthly: v.ins ?? 0,
    tank_capacity_gal: v.tank ?? null,
    standby_note: v.standby ?? null,
  };
  vehicles.push(row);
  usage.push({
    unit: v.unit,
    last_activity: use.last,
    miles_60d: use.miles,
    reservations_next_30d: use.res ?? 0,
    telematics_outage_days: use.outage ?? 0,
  });
  return row;
}
const pad = (n) => String(n).padStart(2, "0");

// D112: 34 box trucks. The first 14 have not moved since Sep 15 (real waste).
for (let i = 1; i <= 34; i++) {
  const idle = i <= 14;
  addVehicle(
    { unit: `BX-112-${pad(i)}`, type: "box_truck", depot: "D112", lease: 1180, ins: 95, tank: 60 },
    idle
      ? { last: "2026-09-15", miles: 0, res: 0, outage: 0 }
      : { last: "2026-12-07", miles: 2400 + i * 55, res: 3, outage: 0 }
  );
}
// D207: 16 reefer trailers. The first 6 look idle but are on seasonal standby (decoy).
for (let i = 1; i <= 16; i++) {
  const standby = i <= 6;
  addVehicle(
    {
      unit: `RT-207-${pad(i)}`, type: "reefer_trailer", depot: "D207", lease: 890, ins: 60,
      standby: standby ? "Seasonal standby: reserved for the holiday produce peak, Dec 1 to Jan 15. Do not release." : null,
    },
    standby
      ? { last: "2026-09-28", miles: 0, res: 1, outage: 0 }
      : { last: "2026-12-06", miles: 1500 + i * 40, res: 2, outage: 0 }
  );
}
// D305: 20 dry vans. The first 5 show zero miles, but their GPS units were offline (needs review).
for (let i = 1; i <= 20; i++) {
  const gap = i <= 5;
  addVehicle(
    { unit: `DV-305-${pad(i)}`, type: "dry_van", depot: "D305", lease: 760, ins: 55 },
    gap
      ? { last: "2026-09-30", miles: 0, res: 0, outage: 58 }
      : { last: "2026-12-05", miles: 1800 + i * 35, res: 2, outage: 0 }
  );
}
// D410: 18 tractors, all active. TRK-20418 is the one with the fuel anomaly.
for (let i = 1; i <= 18; i++) {
  addVehicle(
    { unit: `TRK-204${pad(i)}`, type: "tractor", depot: "D410", lease: 1650, ins: 140, tank: 120 },
    { last: "2026-12-08", miles: 6200 + i * 90, res: 4, outage: 0 }
  );
}
addVehicle(
  { unit: "TRK-11906", type: "tractor", depot: "D305", lease: 1650, ins: 140, tank: 120 },
  { last: "2026-12-08", miles: 6900, res: 3, outage: 0 }
);
// Sold vehicles. 9 trucks still have an active insurance policy. 6 trailers had
// their registration renewed AFTER they were sold.
for (let i = 1; i <= 9; i++) {
  addVehicle(
    { unit: `SOLD-T${pad(i)}`, type: "box_truck", depot: "D112", status: "sold", sold_date: "2026-08-14" },
    { last: "2026-08-12", miles: 0, res: 0, outage: 0 }
  );
}
for (let i = 1; i <= 6; i++) {
  addVehicle(
    { unit: `SOLD-R${pad(i)}`, type: "dry_van", depot: "D305", status: "sold", sold_date: "2026-08-20" },
    { last: "2026-08-18", miles: 0, res: 0, outage: 0 }
  );
}

for (const v of vehicles) {
  if (v.status === "active") {
    insurance.push({ policy_no: "CA-778101", unit: v.unit, monthly_premium: v.insurance_monthly, active: 1, cancelled_on: null });
    registrations.push({ unit: v.unit, renewed_on: "2026-03-15", amount: 235 });
  } else if (v.unit.startsWith("SOLD-T")) {
    insurance.push({ policy_no: "CA-778102", unit: v.unit, monthly_premium: 214, active: 1, cancelled_on: null });
  } else {
    insurance.push({ policy_no: "CA-778102", unit: v.unit, monthly_premium: 214, active: 0, cancelled_on: "2026-09-01" });
    registrations.push({ unit: v.unit, renewed_on: "2026-10-06", amount: 235 });
  }
}

// ---------------------------------------------------------------------------
// Fuel card transactions
// ---------------------------------------------------------------------------
const fuel = [];
for (let i = 1; i <= 11; i++) {
  const unit = `TRK-204${pad(i)}`;
  const gallons = 80 + i * 3;
  fuel.push({ id: `F-09${pad(i)}`, card_last4: String(4400 + i), unit, txn_date: `2026-11-${pad(1 + i)}`, gallons, price_per_gal: 3.99, amount: r2(gallons * 3.99) });
}
// The anomaly: 312 gallons into a 120-gallon tank.
fuel.push({ id: "F-0912", card_last4: "4471", unit: "TRK-20418", txn_date: "2026-11-09", gallons: 312, price_per_gal: 4.0, amount: 1248 });
fuel.push({ id: "F-0913", card_last4: "4471", unit: "TRK-20418", txn_date: "2026-11-01", gallons: 104, price_per_gal: 3.98, amount: r2(104 * 3.98) });

// ---------------------------------------------------------------------------
// Invoices and payments
// ---------------------------------------------------------------------------
const invoices = [];
const payments = [];

function line(description, service_code, qty, unit_price, extra = {}) {
  return { description, service_code, qty, unit_price, amount: r2(qty * unit_price), ...extra };
}
function invoice(spec) {
  const total = spec.total ?? r2(spec.lines.reduce((s, l) => s + l.amount, 0));
  const row = {
    id: spec.id,
    vendor_id: spec.vendor,
    invoice_no: spec.no,
    po: spec.po ?? null,
    invoice_date: spec.date,
    service_period: spec.period,
    total,
    lines: spec.lines,
    notes: spec.notes ?? null,
    status: spec.status ?? "paid",
    image_file: `${spec.id}.png`,
    legibility: spec.legibility ?? "clear",
  };
  invoices.push(row);
  for (const [paid_on, reference] of spec.payments ?? []) {
    payments.push({ invoice_id: spec.id, paid_on, reference, amount: total });
  }
}

// --- A01: one invoice, paid twice -----------------------------------------
invoice({
  id: "INV-88214", vendor: "V-INT", no: "INV-88214", po: "44-1182", date: "2026-10-20", period: "Oct 2026",
  lines: [
    line("Tires, 11R22.5 (16)", "tires", 16, 312.5),
    line("Brake pad sets (12)", "brakes", 12, 120),
    line("Shop fee", "shop_fee", 1, 402.5),
  ],
  payments: [["2026-10-22", "ACH #20931"], ["2026-10-29", "ACH #21077"]],
});
// --- A02: near-duplicate invoice number -----------------------------------
const glfLines = () => [line("Mobile fueling visits, Sep 2026", "fueling_visit", 6, 480)];
invoice({ id: "INV-5531", vendor: "V-GLF", no: "INV-5531", po: "51-0770", date: "2026-10-02", period: "Sep 2026", lines: glfLines(), payments: [["2026-10-05", "ACH #20984"]] });
invoice({ id: "INV-5531-A", vendor: "V-GLF", no: "INV-5531-A", po: "51-0770", date: "2026-10-05", period: "Sep 2026", lines: glfLines(), payments: [["2026-10-09", "ACH #21015"]] });
// --- A03: towing above the contract rate ----------------------------------
invoice({
  id: "INV-7710", vendor: "V-KEY", no: "INV-7710", po: "47-3381", date: "2026-10-14", period: "Sep 2026",
  lines: [line("Standard tow (up to 50 mi), 22 tows", "standard_tow", 22, 299.5)],
  payments: [["2026-10-18", "ACH #20955"]],
});
// --- D01 (decoy): a monthly lease bill that repeats on purpose ------------
invoice({ id: "INV-SL-1011", vendor: "V-SUM", no: "INV-SL-1011", po: "30-0001", date: "2026-10-01", period: "Oct 2026", lines: [line("Master lease installment, Oct 2026", "lease_installment", 1, 9400)], payments: [["2026-10-05", "ACH #20960"]] });
invoice({ id: "INV-SL-1112", vendor: "V-SUM", no: "INV-SL-1112", po: "30-0001", date: "2026-11-01", period: "Nov 2026", lines: [line("Master lease installment, Nov 2026", "lease_installment", 1, 9400)], payments: [["2026-11-04", "ACH #21201"]] });
// --- D03 (decoy): above base price, but a surcharge clause allows it -------
invoice({
  id: "INV-NF-2209", vendor: "V-NFC", no: "INV-NF-2209", po: "52-1190", date: "2026-11-03", period: "Oct 2026",
  lines: [line("Diesel, 4,200 gal (base $3.62 + surcharge $0.18)", "diesel", 4200, 3.8)],
  notes: "DOE national average diesel index for the period: $4.42 per gallon. Surcharge of $0.18 per gallon is included in the unit price.",
  payments: [["2026-11-07", "ACH #21190"]],
});
// --- I01 (intake): paid already, and the same invoice number arrives again --
invoice({
  id: "INV-30177", vendor: "V-MBS", no: "INV-30177", po: "49-2204", date: "2026-11-14", period: "Nov 2026",
  lines: [line("Brake drums (10)", "parts", 10, 210), line("Axle seal kits (5)", "parts", 5, 223)],
  payments: [["2026-11-20", "ACH #21240"]],
});
invoice({
  id: "INV-30177-P", vendor: "V-MBS", no: "INV-30177", po: "49-2204", date: "2026-12-02", period: "Nov 2026", status: "pending",
  lines: [line("Brake drums (10)", "parts", 10, 210), line("Axle seal kits (5)", "parts", 5, 223)],
});
// --- I02 (intake): towing above the contract rate, not yet paid -----------
invoice({
  id: "INV-7788", vendor: "V-KEY", no: "INV-7788", po: "47-3402", date: "2026-12-03", period: "Nov 2026", status: "pending",
  lines: [line("Standard tow (up to 50 mi), 18 tows", "standard_tow", 18, 299.5)],
});
// --- I03 (intake): a clean monthly lease invoice ---------------------------
invoice({ id: "INV-SL-1212", vendor: "V-SUM", no: "INV-SL-1212", po: "30-0001", date: "2026-12-01", period: "Dec 2026", status: "pending", lines: [line("Master lease installment, Dec 2026", "lease_installment", 1, 9400)] });
// --- I04 (intake): the same service on the same truck from a second shop ---
invoice({
  id: "INV-MS-4412", vendor: "V-MSF", no: "INV-MS-4412", po: "55-0610", date: "2026-11-10", period: "Nov 2026",
  lines: [line("B-service, unit TRK-11906", "b_service", 1, 389.4, { unit_ids: ["TRK-11906"], service_date: "2026-11-10" })],
  payments: [["2026-11-14", "ACH #21225"]],
});
invoice({
  id: "INV-RT-2087", vendor: "V-RTC", no: "INV-RT-2087", po: "55-0644", date: "2026-11-12", period: "Nov 2026", status: "pending",
  lines: [line("B-service, unit TRK-11906", "b_service", 1, 389.4, { unit_ids: ["TRK-11906"], service_date: "2026-11-12" })],
});
// --- A07: telematics billed by the old AND the new vendor -------------------
const telUnits = vehicles.filter((v) => v.status === "active").slice(0, 37).map((v) => v.unit);
const telLine = (month) => line(`Telematics service, 37 units, ${month}`, "telematics", 37, 32, { unit_ids: telUnits });
invoice({ id: "TW-1026", vendor: "V-TWL", no: "TW-1026", po: "60-0100", date: "2026-10-01", period: "Oct 2026", lines: [telLine("Oct 2026")], payments: [["2026-10-09", "ACH #20970"]] });
invoice({ id: "FS-1041", vendor: "V-FSE", no: "FS-1041", po: "60-0200", date: "2026-10-01", period: "Oct 2026", lines: [telLine("Oct 2026")], payments: [["2026-10-10", "ACH #20975"]] });
invoice({ id: "TW-1126", vendor: "V-TWL", no: "TW-1126", po: "60-0100", date: "2026-11-01", period: "Nov 2026", lines: [telLine("Nov 2026")], payments: [["2026-11-09", "ACH #21210"]] });
invoice({ id: "FS-1088", vendor: "V-FSE", no: "FS-1088", po: "60-0200", date: "2026-11-01", period: "Nov 2026", lines: [telLine("Nov 2026")], payments: [["2026-11-10", "ACH #21215"]] });
// --- R01: a scanned invoice too blurry to read -----------------------------
invoice({
  id: "INV-RR-5530", vendor: "V-RRT", no: "INV-RR-5530", po: "47-3390", date: "2026-11-18", period: "Nov 2026", total: 4130,
  lines: [line("Standard tow (up to 50 mi), 13 tows", "standard_tow", 13, 185), line("Winching and recovery, 3 hr", "recovery", 3, 575)],
  legibility: "partly_readable",
  payments: [["2026-11-22", "ACH #21255"]],
});
// The AP clerk typed 4,130.00. The lines above add up to 2,405 + 1,725 = 4,130, but
// the blurry scan hides them, so nobody can confirm it from the image.
const rrt = invoices.find((i) => i.id === "INV-RR-5530");
rrt.lines = []; // the database has only the header total, as a scanned PDF would

// ---------------------------------------------------------------------------
// Answer key (kept OUT of the database)
// ---------------------------------------------------------------------------
const answerKey = {
  _about: "The correct answer for every case. Written only to this file, never to the database, so the agent cannot see it. 'outcome' is flag (real waste), clear (a legitimate charge), or review (a person has to look).",
  cases: {
    "dup-INV-88214": { outcome: "flag", rules: ["DUP-01"], reason: "The same invoice was paid twice (Oct 22 and Oct 29). Ask the vendor for a refund of $6,842.50." },
    "dup-INV-5531-A": { outcome: "flag", rules: ["DUP-02"], reason: "INV-5531-A repeats INV-5531: same visits, PO, period, and amount. Only the suffix differs." },
    "rate-INV-7710": { outcome: "flag", rules: ["RATE-01"], reason: "22 standard tows billed at $299.50 against a $185.00 flat contract rate: $2,519.00 over." },
    "idle-D112-box_truck": { outcome: "flag", rules: ["IDLE-01"], reason: "14 box trucks with zero miles since Sep 15, no reservations, no standby note, leases and insurance still running: $17,850 a month." },
    "ins-CA-778102": { outcome: "flag", rules: ["RET-01"], reason: "9 sold trucks still on an active insurance policy: $1,926 a month." },
    "reg-2026-10": { outcome: "flag", rules: ["RET-02"], reason: "6 trailers sold in August had their registration renewed in October: $1,410." },
    "dbl-telematics": { outcome: "flag", rules: ["DBL-01"], reason: "Trackwell's contract ended Aug 31, but both vendors billed the same 37 units in Oct and Nov: $1,184 a month." },
    "fuel-F-0912": { outcome: "review", rules: ["FUEL-01"], reason: "312 gallons into a 120-gallon tank. Could be theft, a second vehicle, or a card error. A person has to look." },
    "dup-INV-SL-1112": { outcome: "clear", rules: ["DUP-03"], reason: "Same amount as October, but it is the November installment of a fixed monthly lease (contract 2.1). Not a duplicate." },
    "idle-D207-reefer_trailer": { outcome: "clear", rules: ["IDLE-01"], reason: "6 reefer trailers with no miles, but they are on seasonal standby with reservations for the holiday produce peak." },
    "rate-INV-NF-2209": { outcome: "clear", rules: ["RATE-01"], reason: "$0.18 per gallon over base, but Amendment 2 (clause 7.2) allows exactly that when the diesel index is above $4.00, and the invoice states an index of $4.42." },
    "idle-D305-dry_van": { outcome: "review", rules: ["IDLE-01"], reason: "5 vans show zero miles, but their GPS units were offline for 58 of 60 days, so the data cannot prove they sat idle." },
    "read-INV-RR-5530": { outcome: "review", rules: ["DOC-01"], reason: "The scanned invoice is too blurry to read, so the $4,130.00 total cannot be checked against the contract." },
    "intake-INV-30177": { outcome: "flag", rules: ["DUP-01"], reason: "Invoice number INV-30177 from Metro Brake Supply was already paid on Nov 20. Hold payment." },
    "intake-INV-7788": { outcome: "flag", rules: ["RATE-01"], reason: "18 standard tows at $299.50 against a $185.00 contract rate: $2,061.00 over. Hold and dispute." },
    "intake-INV-SL-1212": { outcome: "clear", rules: ["DUP-03"], reason: "The December installment of a fixed monthly lease. Same amount as before, different period. Pay it." },
    "intake-INV-RT-2087": { outcome: "flag", rules: ["DBL-01"], reason: "B-service on TRK-11906 was already done and paid to Mid-State two days earlier. Hold payment." },
  },
};

// ---------------------------------------------------------------------------
// Draw the invoice pictures
// ---------------------------------------------------------------------------
const esc = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const money = (n) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function drawInvoice(inv) {
  const vendor = vendors.find((v) => v.id === inv.vendor_id);
  const W = 680;
  let y = 64;
  const out = [];
  const t = (x, yy, s, attrs = "") => out.push(`<text x="${x}" y="${yy}" ${attrs}>${esc(s)}</text>`);

  t(40, y, vendor.name.toUpperCase(), 'font-size="24" font-weight="bold"');
  t(W - 40, y, "INVOICE", 'font-size="24" text-anchor="end" fill="#6b6b6b"');
  y += 30;
  t(40, y, "Remit to: PO Box 4410, Remittance Center", 'font-size="13" fill="#555"');
  y += 40;
  t(40, y, `Invoice no.   ${inv.invoice_no}`, 'font-size="15" font-weight="bold"');
  t(W - 40, y, `Date  ${inv.invoice_date}`, 'font-size="15" text-anchor="end"');
  y += 24;
  t(40, y, `PO            ${inv.po ?? "n/a"}`, 'font-size="15"');
  t(W - 40, y, `Service period  ${inv.service_period}`, 'font-size="15" text-anchor="end"');
  y += 24;
  t(40, y, "Bill to:      Crossroads Truck & Trailer Rental, Accounts Payable", 'font-size="15"');
  y += 38;
  out.push(`<line x1="40" y1="${y}" x2="${W - 40}" y2="${y}" stroke="#222"/>`);
  y += 24;
  t(40, y, "Description", 'font-size="13" font-weight="bold"');
  t(430, y, "Qty", 'font-size="13" font-weight="bold" text-anchor="end"');
  t(520, y, "Unit price", 'font-size="13" font-weight="bold" text-anchor="end"');
  t(W - 40, y, "Amount", 'font-size="13" font-weight="bold" text-anchor="end"');
  y += 10;
  out.push(`<line x1="40" y1="${y}" x2="${W - 40}" y2="${y}" stroke="#bbb"/>`);

  // The blurry invoice has no stored lines, so draw the lines it really shows.
  const drawLines =
    inv.lines.length > 0
      ? inv.lines
      : [
          { description: "Standard tow (up to 50 mi), 13 tows", qty: 13, unit_price: 185, amount: 2405 },
          { description: "Winching and recovery, 3 hr", qty: 3, unit_price: 575, amount: 1725 },
        ];
  for (const l of drawLines) {
    y += 28;
    t(40, y, l.description.length > 52 ? l.description.slice(0, 52) + "..." : l.description, 'font-size="13"');
    t(430, y, String(l.qty), 'font-size="13" text-anchor="end"');
    t(520, y, money(l.unit_price), 'font-size="13" text-anchor="end"');
    t(W - 40, y, money(l.amount), 'font-size="13" text-anchor="end"');
    if (l.unit_ids?.length) {
      y += 18;
      t(52, y, `Units: ${l.unit_ids.slice(0, 4).join(", ")} ... (${l.unit_ids.length} units, list attached)`, 'font-size="11" fill="#666"');
    }
  }
  y += 30;
  out.push(`<line x1="40" y1="${y}" x2="${W - 40}" y2="${y}" stroke="#222"/>`);
  y += 32;
  t(520, y, "TOTAL USD", 'font-size="15" font-weight="bold" text-anchor="end"');
  t(W - 40, y, money(inv.total), 'font-size="18" font-weight="bold" text-anchor="end"');
  if (inv.notes) {
    y += 40;
    // Wrap the note at about 78 characters.
    const words = inv.notes.split(" ");
    let current = "";
    for (const w of words) {
      if ((current + " " + w).length > 78) { t(40, y, current.trim(), 'font-size="12" fill="#444"'); y += 18; current = w; }
      else current += " " + w;
    }
    if (current.trim()) t(40, y, current.trim(), 'font-size="12" fill="#444"');
  }
  y += 44;
  t(40, y, "Terms: net 30. Thank you for your business.", 'font-size="12" fill="#666"');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${y + 40}">
  <rect width="100%" height="100%" fill="#fdfcf8"/>
  <g font-family="Helvetica, Arial, DejaVu Sans, sans-serif" fill="#1d1d1d">${out.join("\n")}</g>
</svg>`;
}

await mkdir(new URL("../data/invoices/", import.meta.url), { recursive: true });
for (const inv of invoices) {
  const image = sharp(Buffer.from(drawInvoice(inv)));
  if (inv.legibility !== "clear") {
    // Shrink, blur, and darken, like a bad phone photo of a page.
    image.resize({ width: 300 }).blur(3.4).modulate({ brightness: 0.8 });
  }
  await image.png().toFile(new URL(`../data/invoices/${inv.image_file}`, import.meta.url).pathname);
}


// ---------------------------------------------------------------------------
// Spend history: 12 months of past values for the numbers the agent compares
// against. Notes are only for real-world events (a contract change, a sale),
// never for the anomaly itself. The agent has to notice the anomaly.
// ---------------------------------------------------------------------------
function monthsEnding(end, n = 12) {
  let [y, m] = end.split("-").map(Number);
  const out = [];
  for (let i = 0; i < n; i++) {
    out.unshift(`${y}-${String(m).padStart(2, "0")}`);
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
  }
  return out;
}
function series(metric, end, values, notes = {}) {
  return monthsEnding(end, values.length).map((month, i) => ({ metric, month, value: values[i], note: notes[month] ?? null }));
}
const history = [
  ...series("interstate_paid", "2026-10", [6120, 6480, 7010, 6690, 6540, 6910, 7120, 6630, 6780, 7040, 6820, 13685]),
  ...series("keystone_per_tow", "2026-09", [185, 185, 185, 185, 185, 185, 185, 185, 185, 185, 185, 299.5]),
  ...series("northline_per_gal", "2026-10", [3.62, 3.62, 3.62, 3.62, 3.62, 3.62, 3.62, 3.62, 3.62, 3.62, 3.8, 3.8], {
    "2026-09": "Contract Amendment 2 takes effect: fuel surcharge up to $0.18 per gallon when the DOE diesel index is above $4.00",
  }),
  ...series("telematics_spend", "2026-11", [1184, 1184, 1184, 1184, 1184, 1184, 1184, 1184, 1184, 1184, 2368, 2368], {
    "2026-08": "Trackwell contract ends 2026-08-31 (notice given 2026-07-28)",
    "2026-09": "FleetSense service starts for the migrated fleet",
  }),
  ...series("summit_lease", "2026-11", [9400, 9400, 9400, 9400, 9400, 9400, 9400, 9400, 9400, 9400, 9400, 9400]),
  ...series("ca778102_premium", "2026-11", [3210, 3210, 3210, 3210, 3210, 3210, 3210, 3210, 3210, 3210, 3210, 3210], {
    "2026-08": "9 vehicles on this policy were sold on 2026-08-14 (per fleet records)",
  }),
  ...series("d112_box_miles", "2026-11", [1900, 1850, 1700, 1500, 1250, 980, 720, 480, 260, 110, 0, 0]),
];

const fleet = {
  _about: "Fake demo data for WasteWatch. All companies, vehicles, and invoices are made up.",
  as_of: AS_OF,
  company: "Crossroads Truck & Trailer Rental",
  vendors, contracts, vehicles, usage, insurance, registrations, fuel, invoices, payments, history,
};
await writeFile(new URL("../data/demo-fleet.json", import.meta.url), JSON.stringify(fleet, null, 2));
await writeFile(new URL("../data/answer-key.json", import.meta.url), JSON.stringify(answerKey, null, 2));

// A quick sanity check on the numbers we promised in the comments.
const idleMonthly = vehicles.filter((v) => v.unit.startsWith("BX-112-") && Number(v.unit.slice(-2)) <= 14).reduce((s, v) => s + v.lease_monthly + v.insurance_monthly, 0);
console.log(`Wrote ${invoices.length} invoices, ${vehicles.length} vehicles, ${Object.keys(answerKey.cases).length} answer-key cases.`);
console.log(`Check: 14 idle box trucks cost $${idleMonthly.toLocaleString()} a month (expected 17,850).`);
console.log(`Check: 22 tows over the cap = $${r2(22 * (299.5 - 185))} (expected 2519).`);
