// Timestamped step log: one JSON line per step in runs/<run-id>.jsonl (not ignored by .gitignore).
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { config } from "./config.mjs";

mkdirSync(config.runsDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
export const RUN_ID = `run-${stamp}`;
export const LOG_FILE = join(config.runsDir, `${RUN_ID}.jsonl`);

export function log(step, data = {}) {
  const entry = { ts: new Date().toISOString(), runId: RUN_ID, step, ...data };
  appendFileSync(LOG_FILE, `${JSON.stringify(entry)}\n`);
  const brief = Object.entries(data).map(([k, v]) => `${k}=${typeof v === "string" ? v.slice(0, 120) : JSON.stringify(v)?.slice(0, 120)}`).join(" ");
  console.log(`${entry.ts} ${step} ${brief}`);
}
