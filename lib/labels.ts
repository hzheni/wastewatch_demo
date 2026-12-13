// Plain labels shared by the pages. No database access here, so both server
// and browser code can import it.

export const TYPE_LABEL: Record<string, string> = {
  duplicate_charge: "Duplicate charges",
  rate_variance: "Rate variance",
  unused_asset: "Unused assets",
  retired_asset_cost: "Costs on retired assets",
  fuel_anomaly: "Fuel anomaly",
  unreadable_document: "Unreadable document",
};

// One color per category. The same colors are used on the bar and the chips.
export const TYPE_COLOR: Record<string, string> = {
  unused_asset: "#b83c0f",
  duplicate_charge: "#1f4e8c",
  retired_asset_cost: "#6f9bd1",
  rate_variance: "#e39a4d",
  fuel_anomaly: "#3b4252",
  unreadable_document: "#8a8a80",
};

export const OUTCOME_LABEL: Record<string, string> = {
  flag: "Flag",
  clear: "Clear",
  review: "Needs a person",
};

// Where the work happens after an owner approves (all mock in this demo).
export const ACTION_INFO: Record<string, { owner: string; channel: string; label: string }> = {
  vendor_dispute: {
    owner: "Accounts Payable",
    channel: "Email to the vendor's accounts receivable contact",
    label: "Dispute with vendor",
  },
  insurer_cancellation: {
    owner: "Risk and Insurance",
    channel: "Email to the insurance broker",
    label: "Insurer cancellation request",
  },
  fleet_ticket: {
    owner: "Fleet Operations",
    channel: "Ticket in the Fleet Ops queue",
    label: "Fleet Ops ticket",
  },
  ap_hold: {
    owner: "Accounts Payable",
    channel: "Payment hold in the ERP, plus a note to the vendor",
    label: "Payment hold",
  },
};

// What we ask the owner to do, by case kind (first part of the case id).
export const ASK_BY_KIND: Record<string, string> = {
  dup: "Recover the second payment and confirm only one invoice is valid.",
  rate: "Request a credit and bill at the contract rate going forward.",
  dbl: "Stop paying this vendor and request a refund for amounts paid after termination.",
  ins: "Remove the sold vehicles from the policy and refund the unearned premium.",
  reg: "Find out why renewals were processed after the sale, and block future renewals.",
  idle: "Confirm whether the units are needed. If not, return, sublease or redeploy them.",
  fuel: "Check with the driver whether another container was filled.",
  read: "Ask the vendor for a legible copy of the invoice.",
};

export const OWNER_EMAIL: Record<string, string> = {
  "Accounts Payable": "accounts-payable@example.com",
  "Fleet Operations": "fleet-operations@example.com",
  "Risk and Insurance": "risk-insurance@example.com",
};
