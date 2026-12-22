// Entry point: node crew/main.mjs   (resumes automatically after a kill)
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FileOmegaDurableTaskJournalStore, FileWorkflowRunStore, createOmega, createWorkflowCheckpointer } from "@future-agi/omega-core";
import { config } from "./config.mjs";
import { cleanGitState, preflight } from "./git.mjs";
import { log, LOG_FILE } from "./log.mjs";
import { tirionProblem } from "./tirion.mjs";
import { loadOrCreatePlan } from "./planner.mjs";
import { buildWorkflow, createTools, maxSupersteps } from "./workflow.mjs";

const planOnly = process.argv.includes("--plan-only");

// Tirion must start before any file is touched (the plan and state are written after this).
if (!planOnly) {
  const tirionIssue = await tirionProblem(config.tirionLocation);
  if (tirionIssue) {
    log("preflight.failed", { problem: tirionIssue });
    console.error(`Preflight failed: ${tirionIssue}`);
    process.exit(2);
  }
  log("preflight.tirion", { bin: config.tirion, source: config.tirionLocation.source });
}

mkdirSync(config.stateDir, { recursive: true });
const plan = loadOrCreatePlan();
log("planner.done", { files: plan.files.length, first: plan.files[0]?.file, last: plan.files.at(-1)?.file });
if (planOnly) {
  for (const f of plan.files) console.log(f.file);
  process.exit(0);
}

// The time budget starts at the first launch and survives restarts.
const budgetFile = join(config.stateDir, "budget.json");
if (!existsSync(budgetFile)) {
  writeFileSync(`${budgetFile}.tmp`, JSON.stringify({ startedAt: Date.now() }));
  renameSync(`${budgetFile}.tmp`, budgetFile);
}
const { startedAt } = JSON.parse(readFileSync(budgetFile, "utf8"));
process.env.NIGHTSHIFT_DEADLINE_MS = String(startedAt + config.budgetHours * 3600_000);

if (existsSync(join(config.stateDir, "done.json"))) {
  log("workflow.already-done", {});
  console.log("The crew already finished. Delete state/done.json to run again.");
  process.exit(0);
}

const problems = await preflight();
if (problems.length) {
  for (const p of problems) log("preflight.failed", { problem: p });
  console.error("Preflight failed; see runs/ log.");
  process.exit(2);
}

// A crash must never leave the process silent: log it and exit non-zero so the supervisor restarts and resumes.
for (const ev of ["uncaughtException", "unhandledRejection"]) {
  process.on(ev, (e) => { log(`process.${ev}`, { error: String(e?.stack ?? e).slice(0, 800) }); process.exit(1); });
}
await cleanGitState();

const app = createOmega({
  tools: createTools(plan),
  journal: { store: new FileOmegaDurableTaskJournalStore(join(config.stateDir, "tool-journal.jsonl")), runId: "nightshift" }
});
const checkpointer = createWorkflowCheckpointer({ store: new FileWorkflowRunStore(join(config.stateDir, "workflow-runs.json")) });

log("workflow.start", { log: LOG_FILE, deadline: process.env.NIGHTSHIFT_DEADLINE_MS });
const run = await app.runWorkflow(buildWorkflow(plan), {}, {
  threadId: "nightshift",
  checkpointer,
  maxSupersteps: maxSupersteps(plan),
  onEvent: (e) => { if (e.kind?.startsWith("workflow.step.")) log("workflow.event", { kind: e.kind, node: e.nodeId }); }
});
log("workflow.end", { status: run.status });
if (run.status === "succeeded") writeFileSync(join(config.stateDir, "done.json"), JSON.stringify({ at: new Date().toISOString() }));
process.exit(run.status === "succeeded" ? 0 : 1);
