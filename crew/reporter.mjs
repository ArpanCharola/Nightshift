// Reporter: a short, honest, slightly cheeky morning report built from the step logs in runs/.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "./config.mjs";

export function collect() {
  const byFile = new Map();
  let usageWaits = 0;
  for (const name of readdirSync(config.runsDir).filter((n) => n.endsWith(".jsonl")).sort()) {
    for (const line of readFileSync(join(config.runsDir, name), "utf8").split("\n").filter(Boolean)) {
      let e;
      try { e = JSON.parse(line); } catch { continue; } // a torn last line after a kill
      if (e.step === "file.result") byFile.set(e.file, e);
      if (e.step === "usage-limit.wait") usageWaits++;
    }
  }
  return { byFile, usageWaits };
}

export function renderReport({ byFile, usageWaits }, polishResult, total) {
  const all = [...byFile.values()];
  const pick = (s) => all.filter((e) => e.status === s);
  const accepted = pick("accepted");
  const rejected = pick("rejected");
  const lines = [
    "# Night Crew morning report",
    "",
    `**${accepted.length} of ${total} files** now wear strict TypeScript. ${rejected.length} were rejected and restored. ${total - all.length} were never reached.`,
    usageWaits ? `The crew hit the Claude usage limit ${usageWaits} time(s), napped until the reset, then carried on.` : "No usage-limit naps tonight.",
    polishResult ? `Polish phase: ${polishResult.fixed} of ${polishResult.attempted} SonarCloud fix rounds went green.` : "Polish phase did not run.",
    "",
    "## Rejected (honest list)",
    ...(rejected.length ? rejected.map((e) => `- \`${e.file}\`: ${String(e.reason).replace(/\s+/g, " ").slice(0, 300)}`) : ["- none. Suspiciously good."]),
    "",
    "## Gate notes (honest)",
    ...(accepted.some((e) => e.gateNote) ? accepted.filter((e) => e.gateNote).map((e) => `- \`${e.file}\`: ${e.gateNote}`) : ["- none: no accepted file had a failing quality gate."]),
    "",
    "## Accepted",
    accepted.length ? accepted.map((e) => `\`${e.file}\``).join(", ") : "none yet.",
    "",
    "_Accepted means: tsc strict and all tests passed, the conversion added no eslint-plugin-sonarjs or SonarCloud issues versus the original .js, and every check could run. A failing gate caused by inherited code is listed above, not hidden. Anything that could not run counted as a fail._"
  ];
  return lines.join("\n");
}

export function writeReport(polishResult, total) {
  const text = renderReport(collect(), polishResult, total);
  writeFileSync(join(config.runsDir, "REPORT.md"), text);
  return text;
}
