// Per-file state, saved atomically after every handoff, so a restart knows exactly where each file stood.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "./config.mjs";

const pathFor = (file) => join(config.stateDir, "files", `${file.replace(/[\\/]/g, "__").replace(/\.\w+$/, "")}.json`);

export const freshState = (file) => ({
  file,
  status: "new", // new | accepted | rejected | skipped
  attempt: 0, // conversions done
  checkedAttempt: 0, // checks done
  converted: false, // the last conversion produced something worth checking
  passed: false, // local checks (tsc, tests, sonarjs) passed
  failure: undefined,
  sonarBaseline: undefined, // per-rule issue counts of the original .js on SonarCloud
  stage: "none", // none | committing | committed | pushed | verified | reverted
  sha: undefined,
  fixSha: undefined,
  gateNote: undefined,
  reported: false
});

export function loadFileState(file) {
  try {
    return { ...freshState(file), ...JSON.parse(readFileSync(pathFor(file), "utf8")) };
  } catch {
    return freshState(file);
  }
}

export function saveFileState(state) {
  const p = pathFor(state.file);
  mkdirSync(join(config.stateDir, "files"), { recursive: true });
  writeFileSync(`${p}.tmp`, JSON.stringify(state, null, 2));
  renameSync(`${p}.tmp`, p);
  return state;
}

export const isTerminal = (s) => ["accepted", "rejected", "skipped"].includes(s.status);
