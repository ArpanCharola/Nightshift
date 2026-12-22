// The Omega workflow graph. Per file, four separate nodes with visible handoffs, each one checkpointed:
//   Converter -> Checker -> (Converter -> Checker)* -> Lander -> Reporter
// plan first, then polish and the final report. A file that already passed or was rejected turns later nodes into no-ops.
import { basename } from "node:path";
import { defineWorkflow, inputStep, outputStep, tool, toolStep } from "@future-agi/omega-core";
import { config } from "./config.mjs";
import { checkStep, convertStep, guard, landStep, recordStep } from "./migrate.mjs";
import { log } from "./log.mjs";
import { polish } from "./polish.mjs";
import { writeReport } from "./reporter.mjs";

export function createTools(plan) {
  // idempotent: a node killed mid-run is re-run on resume instead of refused as "indeterminate";
  // every step starts from the saved per-file state, so a repeat is safe.
  const common = { idempotent: true };
  const fileTool = (name, description, label, fn) =>
    tool({ name, description, inputSchema: { file: "string", n: "number" }, ...common, execute: ({ file, n }) => guard(file, label, () => fn(file, n)) });
  return [
    tool({ name: "nightshift_planner", description: "Planner handoff: the dependency-ordered file list.", inputSchema: {}, ...common, execute: () => ({ files: plan.files.length, first: plan.files[0]?.file }) }),
    fileTool("nightshift_converter", "Converter: one Tirion attempt on one file.", "converter", convertStep),
    fileTool("nightshift_checker", "Checker: tsc strict, tests and sonarjs against the original.", "checker", checkStep),
    fileTool("nightshift_lander", "Lander: commit, push, SonarCloud verdict.", "lander", (file) => landStep(file)),
    fileTool("nightshift_file_reporter", "Reporter: result line and the separate state/logs commit.", "reporter", (file) => recordStep(file)),
    tool({
      name: "nightshift_polish", description: "Keep fixing SonarCloud issues until the time budget ends.", inputSchema: {}, ...common,
      execute: async () => { try { return await polish(); } catch (e) { log("polish.exception", { error: String(e?.stack ?? e).slice(0, 600) }); return { fixed: 0, attempted: 0 }; } }
    }),
    tool({ name: "nightshift_report", description: "Write the morning report.", inputSchema: { total: "number" }, ...common, execute: ({ total }) => ({ report: writeReport(undefined, total).slice(0, 4000) }) })
  ];
}

export function buildWorkflow(plan) {
  const opts = (args) => ({ arguments: args, failOnError: false });
  const steps = [inputStep(), toolStep("plan", "nightshift_planner", { arguments: {} })];
  plan.files.forEach((f, i) => {
    const id = `f${String(i).padStart(3, "0")}_${basename(f.file, ".js").replace(/\W/g, "_")}`;
    for (let n = 1; n <= config.maxAttempts; n++) {
      steps.push(toolStep(`${id}_convert${n}`, "nightshift_converter", opts({ file: f.file, n })));
      steps.push(toolStep(`${id}_check${n}`, "nightshift_checker", opts({ file: f.file, n })));
    }
    steps.push(toolStep(`${id}_land`, "nightshift_lander", opts({ file: f.file, n: 0 })));
    steps.push(toolStep(`${id}_report`, "nightshift_file_reporter", opts({ file: f.file, n: 0 })));
  });
  steps.push(toolStep("polish", "nightshift_polish", { arguments: {}, failOnError: false }));
  steps.push(toolStep("report", "nightshift_report", { arguments: { total: plan.files.length } }));
  steps.push(outputStep("final", { inputFrom: "nodes.report.content" }));
  return defineWorkflow({ id: "nightshift-ts-migration", name: "TypeScript Migration Night Crew", steps }).workflow;
}

export const maxSupersteps = (plan) => plan.files.length * (2 * config.maxAttempts + 2) + 20;
