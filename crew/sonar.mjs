// SonarQube Cloud client: wait for the analysis of one commit, then read the quality gate and issues.
// Network and 5xx errors wait and retry; they never count as the conversion's fault.
import { config } from "./config.mjs";
import { log } from "./log.mjs";
import { countByRule, judgeSonar } from "./judge.mjs";
import { retryTransient, sleep } from "./resilience.mjs";

const { host, projectKey } = config.sonar;

async function api(path, params) {
  const url = `${host}/api/${path}?${new URLSearchParams(params)}`;
  return retryTransient(async () => {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${config.sonar.token}` } });
    if (!res.ok) throw new Error(`SonarCloud ${path} -> HTTP ${res.status}`);
    return res.json();
  }, { label: `sonar ${path}`, maxTries: config.maxTransientRetries });
}

/** Poll until SonarCloud has analysed exactly this commit. Returns the analysis key or throws on timeout. */
export async function waitForAnalysis(sha) {
  const deadline = Date.now() + config.sonar.waitMin * 60_000;
  while (Date.now() < deadline) {
    const { analyses } = await api("project_analyses/search", { project: projectKey, branch: config.branch, ps: "20" });
    const hit = analyses?.find((a) => a.revision === sha);
    if (hit) return hit.key;
    await sleep(config.sonar.pollSec * 1000);
  }
  throw new Error(`no SonarCloud analysis for ${sha} within ${config.sonar.waitMin} min`);
}

export async function gateStatus(analysisId) {
  const { projectStatus } = await api("qualitygates/project_status", { analysisId });
  const failed = (projectStatus.conditions ?? []).filter((c) => c.status === "ERROR").map((c) => `${c.metricKey}=${c.actualValue}`);
  return { ok: projectStatus.status === "OK", status: projectStatus.status, failed };
}

const brief = (i) => ({ key: i.key, rule: i.rule, severity: i.severity, line: i.line, message: i.message, file: i.component.split(":").slice(1).join(":") });

/** All open issues on one file (path relative to repo root). */
export async function issuesForFile(path) {
  const { issues } = await api("issues/search", { componentKeys: `${projectKey}:${path}`, branch: config.branch, resolved: "false", ps: "500" });
  return issues.map(brief);
}

/** Per-rule issue counts of a file as SonarCloud has it now (the original .js, before conversion). undefined = could not read. */
export async function baselineCounts(path) {
  try {
    const counts = countByRule(await issuesForFile(path), (i) => i.rule);
    log("sonar.baseline", { path, counts });
    return counts;
  } catch (e) {
    log("sonar.baseline.cannot-run", { path, error: e.message });
    return undefined;
  }
}

/** All open issues on converted .ts files, for the polish phase. */
export async function openTsIssues() {
  const { issues } = await api("issues/search", { componentKeys: projectKey, branch: config.branch, resolved: "false", ps: "500" });
  return issues.map(brief).filter((i) => i.file.startsWith("target/src/") && i.file.endsWith(".ts"));
}

/**
 * Gate + issues for a pushed commit, judged against the baseline (the original file's issues).
 * A check that cannot run returns ok:false with ran:false.
 */
export async function verifyCommit(sha, path, baseline) {
  if (!baseline) return { ok: false, ran: false, issues: [], regressions: [], error: "no SonarCloud baseline for the original file" };
  try {
    const analysisId = await waitForAnalysis(sha);
    const gate = await gateStatus(analysisId);
    const issues = await issuesForFile(path);
    const verdict = judgeSonar({ gate, issues, baselineCounts: baseline });
    log("sonar.result", { sha, path, gate: gate.status, failedConditions: gate.failed, issues: issues.length, regressions: verdict.regressions, gateNote: verdict.gateNote });
    return { ok: verdict.ok, ran: true, gate, issues, regressions: verdict.regressions, gateNote: verdict.gateNote };
  } catch (e) {
    log("sonar.cannot-run", { sha, error: e.message });
    return { ok: false, ran: false, issues: [], regressions: [], error: e.message };
  }
}

export const describeIssues = (issues) => issues.map((i) => `${i.file}:${i.line ?? "?"} [${i.severity}] ${i.rule}: ${i.message}`).join("\n");
