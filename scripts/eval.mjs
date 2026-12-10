// Runs the agent on every demo case, then prints how it did against the answer key.
//
//   npm run dev                      (in one terminal)
//   npm run eval                     (mock judge, free)
//   npm run eval -- --judge claude-haiku-5-5
//   npm run eval -- --judge claude-sonnet-5-5 --repeat 3
//
// Live judges cost money (about $0.002 per case for Haiku, $0.02 for Sonnet).
// Mock results are NOT evidence about an AI model. Do not put them in the process book.

import fs from "node:fs";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const judge = opt("judge", "mock");
const repeat = Number(opt("repeat", "1"));
const base = opt("url", "http://localhost:3000");

const key = JSON.parse(fs.readFileSync(new URL("../data/answer-key.json", import.meta.url), "utf8")).cases;
const ids = Object.keys(key);

if (judge !== "mock") {
  const estimate = ids.length * repeat * (judge.includes("haiku") ? 0.002 : 0.02);
  console.log(`Live run: ${ids.length} cases x ${repeat} = ${ids.length * repeat} reviews, about $${estimate.toFixed(2)}.`);
}

const post = async (path, body) => {
  const r = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  return r.json();
};

console.log("Scanning records...", await post("/api/detect"));

for (let rep = 1; rep <= repeat; rep++) {
  let next = 0;
  const worker = async () => {
    while (next < ids.length) {
      const id = ids[next++];
      const res = await post("/api/review", { caseId: id, judge });
      console.log(`  [${rep}/${repeat}] ${id.padEnd(28)} ${res.ok ? "done" : "FAILED " + res.error}`);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}

const s = await (await fetch(`${base}/api/eval?judge=${encodeURIComponent(judge)}`)).json();
console.log("\n=== Results for", judge, "===");
if (judge === "mock") console.log("(mock judge: this tests the app, not an AI model)");
console.log(`Correct:        ${s.correct}/${s.n}  (${s.accuracy}%)`);
console.log(`Missed waste:   ${s.missed}  ($${Math.round(s.missedDollars)} cleared by mistake)`);
console.log(`False flags:    ${s.falseFlags}  ($${Math.round(s.falseFlagDollars)} wrongly accused)`);
console.log(`Sent to review: ${s.sentToReview}`);
console.log(`Cited a right rule: ${s.citedRule}/${s.n}`);
for (const b of s.byConf) console.log(`  ${b.confidence.padEnd(6)} confidence: ${b.correct}/${b.n} correct`);
console.log(`Cost: $${s.cost.toFixed(4)}   Avg turns: ${s.avgTurns.toFixed(1)}`);
for (const r of s.rows.filter((r) => !r.correct)) console.log(`  MISS ${r.case_id}: expected ${r.expected}, got ${r.got ?? "not run"} (${r.kind})`);
