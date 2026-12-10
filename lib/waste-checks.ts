// Waste checks done by regular code, not by the model.
//
// Some questions have exact answers: "Was this invoice number already paid?",
// "Is $299.50 over a $185.00 cap?", "How much do 14 idle trucks cost a month?"
// Code answers those the same way every time, for free, and never makes an
// arithmetic mistake. So EVERY DOLLAR AMOUNT in the app comes from this file.
// The agent is told to trust these results and never to redo the math.
//
// Other questions need judgment: "Is this repeat charge a legitimate monthly
// lease bill?", "Are these trucks on seasonal standby?", "Does a contract
// amendment allow the higher price?" Code cannot answer those. So the checks
// are deliberately a little too eager: they also catch DECOYS, charges that
// look like waste to a simple rule. Each case lists what code could not decide
// (`not_checked`), and that is the language model's job.
//
// There are two ways in:
//   detectAudit()    scans everything already paid (the periodic audit)
//   checkInvoice()   checks ONE new invoice before it is paid (prevention)

import "server-only";
import {
  all,
  db,
  loadInvoices,
  money,
  one,
  vendorName,
  type Check,
  type Invoice,
  type Refs,
  type Sizing,
  type UsageRow,
  type VehicleRow,
} from "./db";

// "Today" for the demo data. Fixed so every run gives the same answers.
export const AS_OF = "2026-12-09";

export type CaseType =
  | "duplicate_charge"
  | "rate_variance"
  | "unused_asset"
  | "retired_asset_cost"
  | "fuel_anomaly"
  | "unreadable_document";

export type Candidate = {
  id: string;
  mode: "audit" | "intake";
  type: CaseType;
  title: string;
  subtitle: string;
  vendor_ids: string[];
  depot: string | null;
  invoice_id: string | null;
  headline_amount: number | null;
  recurrence: "one_time" | "monthly";
  sizing: Sizing;
  checks: Check[];
  not_checked: string[];
  refs: Refs;
  facts: Record<string, unknown>;
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const r2 = (n: number) => Math.round(n * 100) / 100;

const daysBetween = (a: string, b: string) =>
  Math.round(Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 86_400_000);

// "INV-5531-A" and "INV-5531" are the same invoice number with a suffix added.
const normalizeNo = (no: string) => no.toUpperCase().replace(/-[A-Z]$/, "");

const sameLines = (a: Invoice, b: Invoice) =>
  JSON.stringify(a.lines.map((l) => [l.description, l.qty, l.unit_price])) ===
  JSON.stringify(b.lines.map((l) => [l.description, l.qty, l.unit_price]));

const TYPE_NOUN: Record<string, string> = {
  box_truck: "box trucks",
  reefer_trailer: "reefer trailers",
  dry_van: "dry vans",
  tractor: "tractors",
};

const pass = (rule_id: string, title: string, detail: string): Check => ({ rule_id, title, result: "pass", detail });

// ---------------------------------------------------------------------------
// Check 1: duplicates (DUP-01, DUP-02, DUP-03)
// ---------------------------------------------------------------------------
// `pool` is the set of invoices to compare against. For the audit it is the
// invoices received earlier. For intake it is every other invoice.

function duplicateChecks(inv: Invoice, pool: Invoice[]) {
  const others = pool.filter((o) => o.vendor_id === inv.vendor_id && o.id !== inv.id);

  const exact = others.filter((o) => o.invoice_no === inv.invoice_no);
  const near = others.filter(
    (o) =>
      o.invoice_no !== inv.invoice_no &&
      o.service_period === inv.service_period &&
      daysBetween(o.invoice_date, inv.invoice_date) <= 10 &&
      (normalizeNo(o.invoice_no) === normalizeNo(inv.invoice_no) || (o.total === inv.total && sameLines(o, inv)))
  );
  const similar = others.filter(
    (o) =>
      o.invoice_no !== inv.invoice_no &&
      o.total === inv.total &&
      o.service_period !== inv.service_period &&
      daysBetween(o.invoice_date, inv.invoice_date) <= 45 &&
      !near.includes(o)
  );

  // The same invoice paid more than once (only possible for invoices already paid).
  const extraPayments = inv.payments.slice(1);

  const describe = (o: Invoice) =>
    `${o.invoice_no} (${o.invoice_date}, ${money(o.total)}, ${o.status}${o.payments[0] ? `, paid ${o.payments[0].paid_on} ${o.payments[0].reference}` : ""})`;

  const checks: Check[] = [];
  if (extraPayments.length > 0) {
    checks.push({
      rule_id: "DUP-01",
      title: "Invoice paid more than once",
      result: "fail",
      detail: `Invoice ${inv.invoice_no} was paid ${inv.payments.length} times: ${inv.payments
        .map((p) => `${p.paid_on} ${p.reference} ${money(p.amount)}`)
        .join("; ")}.`,
    });
  } else if (exact.length > 0) {
    checks.push({
      rule_id: "DUP-01",
      title: "Invoice number already used",
      result: "fail",
      detail: `Invoice number ${inv.invoice_no} was already received from this vendor: ${exact.map(describe).join("; ")}.`,
    });
  } else {
    checks.push(pass("DUP-01", "Invoice number already used", "No other invoice from this vendor has this number, and it was paid once at most."));
  }

  checks.push(
    near.length > 0
      ? {
          rule_id: "DUP-02",
          title: "Near-duplicate invoice",
          result: "fail",
          detail: `Looks like a re-issue of ${near.map(describe).join("; ")}: same period (${inv.service_period}), ${
            near.some((o) => normalizeNo(o.invoice_no) === normalizeNo(inv.invoice_no)) ? "invoice number differs only by a suffix, " : ""
          }${near.some((o) => sameLines(o, inv)) ? "identical line items, " : ""}${money(inv.total)}.`,
        }
      : pass("DUP-02", "Near-duplicate invoice", "No similar invoice from this vendor in the same period.")
  );

  checks.push(
    similar.length > 0
      ? {
          rule_id: "DUP-03",
          title: "Same amount, different period",
          result: "needs_review",
          detail: `Same vendor and the same amount (${money(inv.total)}) as ${similar.map(describe).join("; ")}, but a different service period (${inv.service_period} vs ${similar.map((o) => o.service_period).join(", ")}). Code cannot tell a legitimate recurring bill from a repeat.`,
        }
      : pass("DUP-03", "Same amount, different period", "No other invoice from this vendor has the same amount within 45 days.")
  );

  const sureDuplicate = extraPayments.length > 0 || exact.length > 0 || near.length > 0;
  const amount = extraPayments.length > 0 ? r2(extraPayments.reduce((s, p) => s + p.amount, 0)) : sureDuplicate ? inv.total : 0;
  return { checks, amount, sureDuplicate, anyHit: sureDuplicate || similar.length > 0, exact, near, similar, extraPayments };
}

const DUP_NOT_CHECKED = [
  "Whether a repeated amount is a legitimate recurring charge, such as a fixed monthly lease (read the contract with search_contracts)",
  "Whether the vendor already issued a credit or refund (not in these records)",
];

// ---------------------------------------------------------------------------
// Check 2: contract rate caps (RATE-01)
// ---------------------------------------------------------------------------

function rateChecks(inv: Invoice) {
  const caps = all<{ service_code: string; unit: string; cap_amount: number }>(
    `select rc.service_code, rc.unit, rc.cap_amount from rate_cards rc
       join contracts c on c.id = rc.contract_id where c.vendor_id = ?`,
    inv.vendor_id
  );
  const over: { label: string; amount: number }[] = [];
  const notes: string[] = [];
  for (const line of inv.lines) {
    const cap = caps.find((c) => c.service_code === line.service_code);
    if (!cap) continue;
    if (line.unit_price > cap.cap_amount + 0.004) {
      const amount = r2((line.unit_price - cap.cap_amount) * line.qty);
      over.push({
        label: `${line.qty} x (${money(line.unit_price)} billed - ${money(cap.cap_amount)} contract rate) per ${cap.unit}`,
        amount,
      });
      notes.push(`${line.description}: billed ${money(line.unit_price)} per ${cap.unit}, contract cap ${money(cap.cap_amount)}, ${line.qty} x ${money(line.unit_price - cap.cap_amount)} = ${money(amount)} over.`);
    }
  }
  const check: Check =
    over.length > 0
      ? { rule_id: "RATE-01", title: "Billed rate above contract rate", result: "fail", detail: notes.join(" ") }
      : pass("RATE-01", "Billed rate above contract rate", "Every priced line is at or under the contract rate (or has no rate card).");
  return { check, over, amount: r2(over.reduce((s, o) => s + o.amount, 0)) };
}

const RATE_NOT_CHECKED = [
  "Contract amendments or surcharge clauses that could allow a higher price (read the contract with search_contracts)",
];

// ---------------------------------------------------------------------------
// Check 3: the same service billed twice by different vendors (DBL-01)
// ---------------------------------------------------------------------------

function serviceOverlap(inv: Invoice, pool: Invoice[]) {
  const hits: { mine: string; other: Invoice; unit: string; amount: number }[] = [];
  for (const line of inv.lines) {
    if (!line.unit_ids?.length || !line.service_date) continue;
    for (const o of pool) {
      if (o.vendor_id === inv.vendor_id || o.id === inv.id) continue;
      for (const ol of o.lines) {
        if (ol.service_code !== line.service_code || !ol.service_date || !ol.unit_ids) continue;
        const shared = ol.unit_ids.find((u) => line.unit_ids!.includes(u));
        if (shared && daysBetween(ol.service_date, line.service_date) <= 7) {
          hits.push({ mine: line.description, other: o, unit: shared, amount: line.amount });
        }
      }
    }
  }
  const check: Check =
    hits.length > 0
      ? {
          rule_id: "DBL-01",
          title: "Same service billed by two vendors",
          result: "fail",
          detail: hits
            .map((h) => `${h.mine} (${money(h.amount)}) matches ${h.other.invoice_no} from ${vendorName(h.other.vendor_id)} (${h.other.status}): same unit ${h.unit}, same service, within 7 days.`)
            .join(" "),
        }
      : pass("DBL-01", "Same service billed by two vendors", "No other vendor billed the same service on the same unit within 7 days.");
  return { check, amount: r2(hits.reduce((s, h) => s + h.amount, 0)), hits };
}

// ---------------------------------------------------------------------------
// Check 4: can the scanned invoice be read? (DOC-01)
// ---------------------------------------------------------------------------

function legibilityCheck(inv: Invoice): Check {
  if (inv.legibility === "clear" || inv.total < 1000) {
    return pass("DOC-01", "Invoice image is readable", "The invoice image is clear.");
  }
  return {
    rule_id: "DOC-01",
    title: "Invoice image is readable",
    result: "needs_review",
    detail: `The scanned image of ${inv.invoice_no} is only ${inv.legibility.replace("_", " ")}. The total entered by accounts payable (${money(inv.total)}) cannot be confirmed against the contract.`,
  };
}

// ---------------------------------------------------------------------------
// INTAKE: check one invoice before it is paid
// ---------------------------------------------------------------------------

export function checkInvoice(invoiceId: string): Candidate {
  const invoices = loadInvoices();
  const inv = invoices.find((i) => i.id === invoiceId);
  if (!inv) throw new Error(`Invoice ${invoiceId} not found`);
  const pool = invoices.filter((i) => i.id !== inv.id);

  const dup = duplicateChecks(inv, pool);
  const rate = rateChecks(inv);
  const dbl = serviceOverlap(inv, pool);
  const doc = legibilityCheck(inv);

  const hit = dup.sureDuplicate ? inv.total : r2(rate.amount + dbl.amount);
  const lines: { label: string; amount: number }[] = [];
  if (dup.sureDuplicate) lines.push({ label: `Invoice ${inv.invoice_no} would be paid again`, amount: inv.total });
  else {
    for (const o of rate.over) lines.push(o);
    for (const h of dbl.hits) lines.push({ label: `${h.mine}, already billed by ${vendorName(h.other.vendor_id)}`, amount: h.amount });
  }

  return {
    id: `intake-${inv.invoice_no}`,
    mode: "intake",
    type: dup.sureDuplicate || dbl.hits.length > 0 ? "duplicate_charge" : rate.amount > 0 ? "rate_variance" : "duplicate_charge",
    title: `Check before paying: ${vendorName(inv.vendor_id)} ${inv.invoice_no}`,
    subtitle: `${money(inv.total)} for ${inv.service_period}, dated ${inv.invoice_date}, ${inv.status}`,
    vendor_ids: [inv.vendor_id],
    depot: null,
    invoice_id: inv.id,
    headline_amount: hit > 0 ? hit : null,
    recurrence: "one_time",
    sizing: {
      method: hit > 0 ? "Amount that would be overpaid if this invoice were paid as submitted." : "No overpayment found by the code checks.",
      lines,
    },
    checks: [...dup.checks, rate.check, dbl.check, doc],
    not_checked: [...DUP_NOT_CHECKED, ...RATE_NOT_CHECKED],
    refs: { invoices: [inv.id, ...dup.exact.map((o) => o.id), ...dup.near.map((o) => o.id), ...dup.similar.map((o) => o.id), ...dbl.hits.map((h) => h.other.id)] },
    facts: {
      invoice_status: inv.status,
      invoice_total: inv.total,
      exact_matches: dup.exact.map((o) => o.id),
      near_matches: dup.near.map((o) => o.id),
      similar_matches: dup.similar.map((o) => ({ id: o.id, service_period: o.service_period })),
      rate_over_amount: rate.amount,
      rate_over_lines: rate.over.length,
      double_billed_amount: dbl.amount,
    },
  };
}

// ---------------------------------------------------------------------------
// AUDIT: scan everything already paid
// ---------------------------------------------------------------------------

function detectDoubleTelematics(): Candidate | null {
  const paid = loadInvoices("status = 'paid'");
  const byPeriod = new Map<string, { inv: Invoice; units: string[] }[]>();
  for (const inv of paid) {
    for (const l of inv.lines) {
      if (l.service_code !== "telematics" || !l.unit_ids) continue;
      byPeriod.set(inv.service_period, [...(byPeriod.get(inv.service_period) ?? []), { inv, units: l.unit_ids }]);
    }
  }
  const doubled: { period: string; a: Invoice; b: Invoice; shared: number; amount: number }[] = [];
  for (const [period, entries] of byPeriod) {
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        if (entries[i].inv.vendor_id === entries[j].inv.vendor_id) continue;
        const shared = entries[i].units.filter((u) => entries[j].units.includes(u)).length;
        if (shared > 0) {
          doubled.push({ period, a: entries[i].inv, b: entries[j].inv, shared, amount: Math.min(entries[i].inv.total, entries[j].inv.total) });
        }
      }
    }
  }
  if (doubled.length === 0) return null;

  const monthly = doubled[doubled.length - 1].amount;
  const paidTwice = r2(doubled.reduce((s, d) => s + d.amount, 0));
  const vendors = [...new Set(doubled.flatMap((d) => [d.a.vendor_id, d.b.vendor_id]))];
  return {
    id: "dbl-telematics",
    mode: "audit",
    type: "duplicate_charge",
    title: "Telematics billed by two vendors",
    subtitle: `${vendors.map(vendorName).join(" and ")}, ${doubled[0].shared} units, ${doubled.map((d) => d.period).join(" and ")}`,
    vendor_ids: vendors,
    depot: null,
    invoice_id: null,
    headline_amount: monthly,
    recurrence: "monthly",
    sizing: {
      method: "The smaller of the two vendors' bills for each period, since only one service was needed.",
      lines: [
        ...doubled.map((d) => ({ label: `${d.period}: both vendors billed the same ${d.shared} units (${d.a.invoice_no} and ${d.b.invoice_no})`, amount: d.amount })),
        { label: `Already paid twice so far (${doubled.length} periods)`, amount: paidTwice },
      ],
    },
    checks: [
      {
        rule_id: "DBL-01",
        title: "Same service billed by two vendors",
        result: "fail",
        detail: `${vendors.map(vendorName).join(" and ")} both billed the same ${doubled[0].shared} units for ${doubled.map((d) => d.period).join(" and ")}. Invoices: ${doubled.map((d) => `${d.a.invoice_no} + ${d.b.invoice_no}`).join("; ")}. All were paid.`,
      },
    ],
    not_checked: ["Which vendor's contract is the current one (read both contracts with search_contracts)", "Whether a vendor issued a credit already"],
    refs: { invoices: doubled.flatMap((d) => [d.a.id, d.b.id]), units: [] },
    facts: { periods: doubled.map((d) => d.period), monthly, paid_twice_so_far: paidTwice },
  };
}

function detectDuplicates(skipInvoiceIds: Set<string>): Candidate[] {
  const paid = loadInvoices("status = 'paid'");
  const out: Candidate[] = [];
  paid.forEach((inv, i) => {
    if (skipInvoiceIds.has(inv.id)) return;
    const dup = duplicateChecks(inv, paid.slice(0, i));
    if (!dup.anyHit) return;
    out.push({
      id: `dup-${inv.invoice_no}`,
      mode: "audit",
      type: "duplicate_charge",
      title: dup.extraPayments.length > 0 ? `Invoice paid ${inv.payments.length} times` : dup.sureDuplicate ? "Possible duplicate invoice" : "Repeated amount from the same vendor",
      subtitle: `${vendorName(inv.vendor_id)}, ${inv.invoice_no}${inv.po ? `, PO ${inv.po}` : ""}`,
      vendor_ids: [inv.vendor_id],
      depot: null,
      invoice_id: inv.id,
      headline_amount: dup.amount > 0 ? dup.amount : inv.total,
      recurrence: "one_time",
      sizing: {
        method: dup.extraPayments.length > 0 ? "Every payment after the first." : dup.sureDuplicate ? "The full amount of the repeated invoice." : "The amount that would be wasted IF this repeat were a duplicate (not confirmed).",
        lines:
          dup.extraPayments.length > 0
            ? [
                { label: `Payment 1 (${inv.payments[0].paid_on})`, amount: inv.payments[0].amount },
                ...dup.extraPayments.map((p, k) => ({ label: `Payment ${k + 2} (${p.paid_on}), the repeat`, amount: p.amount })),
              ]
            : [{ label: `${inv.invoice_no} (${inv.invoice_date})`, amount: inv.total }],
      },
      checks: dup.checks,
      not_checked: DUP_NOT_CHECKED,
      refs: { invoices: [inv.id, ...dup.exact.map((o) => o.id), ...dup.near.map((o) => o.id), ...dup.similar.map((o) => o.id)] },
      facts: {
        sure_duplicate: dup.sureDuplicate,
        payments: inv.payments.length,
        similar_matches: dup.similar.map((o) => ({ id: o.id, service_period: o.service_period })),
        service_period: inv.service_period,
      },
    });
  });
  return out;
}

function detectRates(): Candidate[] {
  const out: Candidate[] = [];
  for (const inv of loadInvoices("status = 'paid'")) {
    const rate = rateChecks(inv);
    if (rate.over.length === 0) continue;
    out.push({
      id: `rate-${inv.invoice_no}`,
      mode: "audit",
      type: "rate_variance",
      title: `${inv.lines[0]?.service_code === "diesel" ? "Fuel" : "Service"} billed above contract rate`,
      subtitle: `${vendorName(inv.vendor_id)}, ${inv.invoice_no}, ${inv.service_period}`,
      vendor_ids: [inv.vendor_id],
      depot: null,
      invoice_id: inv.id,
      headline_amount: rate.amount,
      recurrence: "one_time",
      sizing: { method: "Quantity x (billed price - contract price).", lines: rate.over },
      checks: [rate.check],
      not_checked: RATE_NOT_CHECKED,
      refs: { invoices: [inv.id] },
      facts: { over_amount: rate.amount, notes: inv.notes, invoice_total: inv.total },
    });
  }
  return out;
}

function detectIdle(): Candidate[] {
  type V = VehicleRow & UsageRow;
  const idle = all<V>(
    `select v.*, u.last_activity, u.miles_60d, u.reservations_next_30d, u.telematics_outage_days
       from vehicles v join usage u on u.unit = v.unit
      where v.status = 'active' and u.miles_60d = 0 order by v.unit`
  );
  const groups = new Map<string, V[]>();
  for (const v of idle) groups.set(`${v.depot}-${v.type}`, [...(groups.get(`${v.depot}-${v.type}`) ?? []), v]);

  const out: Candidate[] = [];
  for (const [key, units] of groups) {
    const n = units.length;
    const lease = r2(units.reduce((s, u) => s + u.lease_monthly, 0));
    const ins = r2(units.reduce((s, u) => s + u.insurance_monthly, 0));
    const monthly = r2(lease + ins);
    const reservations = units.reduce((s, u) => s + u.reservations_next_30d, 0);
    const standby = [...new Set(units.map((u) => u.standby_note).filter((x): x is string => !!x))];
    const avgOutage = units.reduce((s, u) => s + u.telematics_outage_days, 0) / n;
    const minIdleDays = Math.min(...units.map((u) => daysBetween(AS_OF, u.last_activity ?? AS_OF)));
    const noun = TYPE_NOUN[units[0].type] ?? units[0].type;
    const where = `${units[0].depot_name} (${units[0].depot})`;

    out.push({
      id: `idle-${key}`,
      mode: "audit",
      type: "unused_asset",
      title: `${n} ${noun} idle for 60+ days`,
      subtitle: `Depot ${units[0].depot} - ${units[0].depot_name}`,
      vendor_ids: [],
      depot: units[0].depot,
      invoice_id: null,
      headline_amount: monthly,
      recurrence: "monthly",
      sizing: {
        method: "Monthly lease plus monthly insurance for every idle unit.",
        lines: [
          { label: `${n} x ${money(units[0].lease_monthly)} lease`, amount: lease },
          { label: `${n} x ${money(units[0].insurance_monthly)} insurance`, amount: ins },
        ],
      },
      checks: [
        {
          rule_id: "IDLE-01",
          title: "Paid for but unused",
          result: "fail",
          detail: `${n} ${noun} at ${where} recorded 0 miles in the last 60 days (last activity ${units.map((u) => u.last_activity).sort()[0]} to ${units.map((u) => u.last_activity).sort().at(-1)}) and still carry leases and insurance: ${money(monthly)} a month.`,
        },
        reservations > 0 || standby.length > 0
          ? {
              rule_id: "IDLE-02",
              title: "Reservations or standby status",
              result: "needs_review",
              detail: `${reservations} reservation(s) are booked for the next 30 days.${standby.length ? ` Vehicle note: "${standby[0]}"` : ""} Code cannot tell whether that makes the idle time legitimate.`,
            }
          : pass("IDLE-02", "Reservations or standby status", "No reservations in the next 30 days and no standby note on any unit."),
        avgOutage > 30
          ? {
              rule_id: "IDLE-03",
              title: "Telematics coverage",
              result: "needs_review",
              detail: `GPS units were offline an average of ${Math.round(avgOutage)} of the last 60 days, so "0 miles" may be a data gap rather than idle time.`,
            }
          : pass("IDLE-03", "Telematics coverage", "GPS data covered the full 60 days."),
      ],
      not_checked: [
        "Whether seasonal standby, a backup role, or an upcoming reservation makes the idle time legitimate (read the vehicle notes)",
        "Whether early-termination fees or resale value change the savings (not in these records)",
      ],
      refs: { units: units.map((u) => u.unit) },
      facts: { units: n, reservations, standby_notes: standby, avg_outage_days: Math.round(avgOutage), min_idle_days: minIdleDays, monthly },
    });
  }
  return out;
}

function detectRetired(): Candidate[] {
  const out: Candidate[] = [];

  // Insurance still active on sold vehicles.
  type P = { policy_no: string; unit: string; monthly_premium: number; sold_date: string };
  const pol = all<P>(
    `select p.policy_no, p.unit, p.monthly_premium, v.sold_date from insurance_policies p
       join vehicles v on v.unit = p.unit where v.status = 'sold' and p.active = 1 order by p.unit`
  );
  const byPolicy = new Map<string, P[]>();
  for (const p of pol) byPolicy.set(p.policy_no, [...(byPolicy.get(p.policy_no) ?? []), p]);
  for (const [policyNo, rows] of byPolicy) {
    const monthly = r2(rows.reduce((s, r) => s + r.monthly_premium, 0));
    const soldDates = rows.map((r) => r.sold_date).sort();
    out.push({
      id: `ins-${policyNo}`,
      mode: "audit",
      type: "retired_asset_cost",
      title: `Insurance still active on ${rows.length} sold units`,
      subtitle: `Commercial auto policy ${policyNo}`,
      vendor_ids: [],
      depot: null,
      invoice_id: null,
      headline_amount: monthly,
      recurrence: "monthly",
      sizing: { method: "Monthly premium for every sold unit still on the policy.", lines: [{ label: `${rows.length} x ${money(rows[0].monthly_premium)} premium`, amount: monthly }] },
      checks: [
        {
          rule_id: "RET-01",
          title: "Insurance on a sold vehicle",
          result: "fail",
          detail: `${rows.length} vehicles sold between ${soldDates[0]} and ${soldDates.at(-1)} are still on active policy ${policyNo}, ${daysBetween(AS_OF, soldDates.at(-1)!)} to ${daysBetween(AS_OF, soldDates[0])} days after sale: ${money(monthly)} a month.`,
        },
      ],
      not_checked: ["Whether a pending title transfer or a policy grace period still requires coverage (ask Risk and Insurance)"],
      refs: { units: rows.map((r) => r.unit), policies: [policyNo] },
      facts: { units: rows.length, monthly, earliest_sold: soldDates[0], latest_sold: soldDates.at(-1) },
    });
  }

  // Registration renewed after the vehicle was sold.
  type R = { unit: string; renewed_on: string; amount: number; sold_date: string };
  const reg = all<R>(
    `select r.unit, r.renewed_on, r.amount, v.sold_date from registrations r
       join vehicles v on v.unit = r.unit where v.status = 'sold' and r.renewed_on > v.sold_date order by r.unit`
  );
  const byMonth = new Map<string, R[]>();
  for (const r of reg) byMonth.set(r.renewed_on.slice(0, 7), [...(byMonth.get(r.renewed_on.slice(0, 7)) ?? []), r]);
  for (const [month, rows] of byMonth) {
    const total = r2(rows.reduce((s, r) => s + r.amount, 0));
    out.push({
      id: `reg-${month}`,
      mode: "audit",
      type: "retired_asset_cost",
      title: `Registration renewed on ${rows.length} sold trailers`,
      subtitle: `Renewals dated ${month}`,
      vendor_ids: [],
      depot: null,
      invoice_id: null,
      headline_amount: total,
      recurrence: "one_time",
      sizing: { method: "Renewal fee for every vehicle renewed after its sale date.", lines: [{ label: `${rows.length} x ${money(rows[0].amount)} renewal`, amount: total }] },
      checks: [
        {
          rule_id: "RET-02",
          title: "Registration renewed after sale",
          result: "fail",
          detail: `${rows.length} vehicles were sold on ${[...new Set(rows.map((r) => r.sold_date))].join(" / ")} but their registration was renewed on ${rows[0].renewed_on}: ${money(total)}.`,
        },
      ],
      not_checked: ["Whether the buyer reimbursed the renewal, or the state refunds it (ask Fleet Operations)"],
      refs: { units: rows.map((r) => r.unit) },
      facts: { units: rows.length, total, renewed_on: rows[0].renewed_on },
    });
  }
  return out;
}

function detectFuel(): Candidate[] {
  type F = { id: string; card_last4: string; unit: string; txn_date: string; gallons: number; price_per_gal: number; amount: number; tank_capacity_gal: number };
  const rows = all<F>(
    `select f.*, v.tank_capacity_gal from fuel_txns f join vehicles v on v.unit = f.unit
      where v.tank_capacity_gal is not null and f.gallons > v.tank_capacity_gal * 1.05`
  );
  return rows.map((f) => {
    const excess = r2(f.gallons - f.tank_capacity_gal);
    const amount = r2(excess * f.price_per_gal);
    return {
      id: `fuel-${f.id}`,
      mode: "audit" as const,
      type: "fuel_anomaly" as const,
      title: "Fuel purchase exceeds tank capacity",
      subtitle: `Card ending ${f.card_last4}, unit ${f.unit}, ${f.txn_date}`,
      vendor_ids: [],
      depot: null,
      invoice_id: null,
      headline_amount: amount,
      recurrence: "one_time" as const,
      sizing: { method: "Gallons beyond the tank capacity x price per gallon.", lines: [{ label: `${excess} gal over capacity x ${money(f.price_per_gal)}`, amount }] },
      checks: [
        {
          rule_id: "FUEL-01",
          title: "Purchase larger than the tank",
          result: "fail" as const,
          detail: `${f.gallons} gallons were bought for ${f.unit}, whose tank holds ${f.tank_capacity_gal} gallons (${excess} over).`,
        },
      ],
      not_checked: ["Why: the card may have been used on another vehicle or a fuel container, or this may be misuse (ask the driver and Fleet Operations)"],
      refs: { units: [f.unit], fuel_txns: [f.id] },
      facts: { gallons: f.gallons, tank: f.tank_capacity_gal, excess_gallons: excess, amount },
    };
  });
}

function detectUnreadable(): Candidate[] {
  return loadInvoices("status = 'paid' and legibility != 'clear'")
    .filter((inv) => inv.total >= 1000)
    .map((inv) => ({
      id: `read-${inv.invoice_no}`,
      mode: "audit" as const,
      type: "unreadable_document" as const,
      title: "Paid invoice that cannot be read",
      subtitle: `${vendorName(inv.vendor_id)}, ${inv.invoice_no}, ${money(inv.total)}`,
      vendor_ids: [inv.vendor_id],
      depot: null,
      invoice_id: inv.id,
      headline_amount: null,
      recurrence: "one_time" as const,
      sizing: { method: "Unknown until the invoice can be read.", lines: [] },
      checks: [legibilityCheck(inv)],
      not_checked: ["Whether the billed rates match the contract (the line items are not readable)"],
      refs: { invoices: [inv.id] },
      facts: { invoice_total: inv.total, legibility: inv.legibility },
    }));
}

export function detectAudit(): Candidate[] {
  const telematics = detectDoubleTelematics();
  const claimed = new Set<string>(telematics?.refs.invoices ?? []);
  return [
    ...detectDuplicates(claimed),
    ...detectRates(),
    ...detectIdle(),
    ...detectRetired(),
    ...(telematics ? [telematics] : []),
    ...detectFuel(),
    ...detectUnreadable(),
  ];
}

// ---------------------------------------------------------------------------
// Saving what the checks found
// ---------------------------------------------------------------------------

export function saveCandidates(cands: Candidate[]) {
  const stmt = db.prepare(`
    insert into cases (id, mode, type, title, subtitle, vendor_ids, depot, invoice_id, headline_amount, recurrence,
                       sizing, checks, not_checked, refs, facts)
    values (@id, @mode, @type, @title, @subtitle, @vendor_ids, @depot, @invoice_id, @headline_amount, @recurrence,
            @sizing, @checks, @not_checked, @refs, @facts)
    on conflict(id) do update set
      type = excluded.type, title = excluded.title, subtitle = excluded.subtitle, vendor_ids = excluded.vendor_ids,
      depot = excluded.depot, invoice_id = excluded.invoice_id, headline_amount = excluded.headline_amount,
      recurrence = excluded.recurrence, sizing = excluded.sizing, checks = excluded.checks,
      not_checked = excluded.not_checked, refs = excluded.refs, facts = excluded.facts`);
  db.transaction(() => {
    for (const c of cands) {
      stmt.run({
        ...c,
        vendor_ids: JSON.stringify(c.vendor_ids),
        sizing: JSON.stringify(c.sizing),
        checks: JSON.stringify(c.checks),
        not_checked: JSON.stringify(c.not_checked),
        refs: JSON.stringify(c.refs),
        facts: JSON.stringify(c.facts),
      });
    }
  })();
}

// Runs the periodic audit, and also checks every invoice that is waiting to be paid.
export function runDetection() {
  const audit = detectAudit();
  saveCandidates(audit);
  const pending = all<{ id: string }>("select id from invoices where status = 'pending'");
  const intake = pending.map((p) => checkInvoice(p.id));
  saveCandidates(intake);
  return { audit: audit.length, intake: intake.length };
}

export function checkPendingInvoice(invoiceId: string) {
  const cand = checkInvoice(invoiceId);
  saveCandidates([cand]);
  return cand.id;
}

// Used by the dashboard to say when the last scan ran.
export function lastDetectionTime(): string | null {
  return one<{ t: string | null }>("select max(detected_at) as t from cases")?.t ?? null;
}
