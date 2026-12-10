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
