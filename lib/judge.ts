// Picks who reviews a case: the free mock judge, or a real Claude model.
// The live agent file is only loaded when it is needed, so the app starts
// and works without an API key.

import "server-only";
import { runMockJudge } from "./mock-judge";

export type JudgeName = "mock" | "claude-haiku-5-5" | "claude-sonnet-5-5";
export const JUDGES: { id: JudgeName; label: string; note: string }[] = [
  { id: "mock", label: "Mock judge (free)", note: "Plain rules, no AI model. For testing the app only." },
  { id: "claude-haiku-5-5", label: "Claude Haiku (live)", note: "Real model. About $0.002 per case." },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet (live)", note: "Real model. About $0.02 per case." },
];

export async function review(caseId: string, judge: JudgeName) {
  if (judge === "mock") return runMockJudge(caseId);
  const { runLiveJudge } = await import("./agent");
  return runLiveJudge(caseId, judge);
}
