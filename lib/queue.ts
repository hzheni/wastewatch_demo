// Turns the case list into the action queue shown on the Audit page.
// Reads only. Nothing here changes data.

import "server-only";
import { buildDraft } from "./drafts";
import { ACTION_INFO, ASK_BY_KIND, OWNER_EMAIL } from "./labels";
import { listCases, type CaseListItem } from "./queries";

export type Group = "action" | "review" | "none" | "unreviewed";
export type State = "open" | "sent" | "recovered" | "needs_info" | "dismissed";

export type QRow = {
  id: string;
  issue: string;
  amount: number;
  monthly: boolean;
  owner: string;
  confidence: string | null;
  group: Group;
  state: State;
  recovered: number;
  summary: string | null;
  ask: string;
};

function toRow({ c, finding, decision, action }: CaseListItem): QRow {
  const draft = finding?.draft ?? buildDraft(c);
  const owner = ACTION_INFO[draft.kind]?.owner ?? "Fleet Operations";
  const base = {
    id: c.id,
    issue: c.title,
    amount: c.headline_amount ?? 0,
    monthly: c.recurrence === "monthly",
    owner,
    confidence: finding?.confidence ?? null,
    recovered: action?.recovered_amount ?? 0,
    summary: finding?.summary ?? null,
    ask: ASK_BY_KIND[c.id.split("-")[0]] ?? "Review and decide the next step.",
  };
  let group: Group;
  let state: State = "open";
  if (!finding) group = "unreviewed";
  else if (decision?.decision === "approved") {
    group = "action";
    state = action?.status === "recovered" ? "recovered" : "sent";
  } else if (decision?.decision === "dismissed") {
    group = "none";
    state = "dismissed";
  } else if (decision?.decision === "needs_info") {
    group = "review";
    state = "needs_info";
  } else if (finding.outcome === "flag") group = "action";
  else if (finding.outcome === "review") group = "review";
  else group = "none";
  return { ...base, group, state };
}

export function buildQueue() {
  const rows = listCases("audit").map(toRow);
  const by = (g: Group) => rows.filter((r) => r.group === g);
  return { rows, action: by("action"), review: by("review"), none: by("none"), unreviewed: by("unreviewed") };
}

export type OwnerReport = { owner: string; to: string; items: QRow[] };

// One report per owner, made of the action items not yet sent.
export function ownerReports(action: QRow[]): OwnerReport[] {
  const map = new Map<string, QRow[]>();
  for (const r of action.filter((x) => x.state === "open")) map.set(r.owner, [...(map.get(r.owner) ?? []), r]);
  return [...map.entries()]
    .map(([owner, items]) => ({ owner, to: OWNER_EMAIL[owner] ?? "", items }))
    .sort((a, b) => b.items.length - a.items.length);
}
