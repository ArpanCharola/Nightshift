// Converter: one headless Tirion call per file. Sonnet 5.5, medium effort, no sub-agents.
import { config } from "./config.mjs";
import { log } from "./log.mjs";
import { run } from "./proc.mjs";
import { backoffMs, isTransient } from "./resilience.mjs";

const LIMIT_RE = /usage limit|limit reached|rate.?limit|too many requests|quota|out of (credits|usage)|\b429\b/i;

/** Milliseconds until the usage limit resets, parsed from Tirion/Claude output; undefined if none found. */
export function parseResetMs(text, now = Date.now()) {
  const rel = /reset(?:s)?\s+in\s+(?:(\d+)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?/i.exec(text);
  if (rel && (rel[1] || rel[2])) return ((Number(rel[1] ?? 0) * 60) + Number(rel[2] ?? 0)) * 60_000;
  const iso = /reset(?:s)?\s+(?:at\s+)?(\d{4}-\d{2}-\d{2}T[\d:.]+Z?)/i.exec(text);
  if (iso) { const t = Date.parse(iso[1]); if (!Number.isNaN(t)) return Math.max(0, t - now); }
  const clock = /reset(?:s)?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(text);
  if (clock) {
    let h = Number(clock[1]);
    if (clock[3]) h = (h % 12) + (clock[3].toLowerCase() === "pm" ? 12 : 0);
    const at = new Date(now);
    at.setHours(h, Number(clock[2] ?? 0), 0, 0);
    if (at.getTime() <= now) at.setDate(at.getDate() + 1);
    return at.getTime() - now;
  }
  return undefined;
}

export const looksLikeUsageLimit = (text) => LIMIT_RE.test(text);

export function buildPrompt(file, { failure, lessons }) {
  const ts = file.replace(/\.js$/, ".ts");
  return [
    `Convert ${file} to strict TypeScript.`,
    `Create ${ts} and delete ${file}. Keep runtime behaviour identical; the existing mocha tests must still pass unchanged.`,
    "Rules: no `any`, no `@ts-ignore`/`@ts-expect-error`, no `as unknown as`, no non-null assertions unless unavoidable. Export the same names. Keep the existing import style.",
    "Other files are still JavaScript (allowJs, checkJs off): import them as they are.",
    `Edit ONLY ${file} and ${ts}. Do not touch tests, config, package.json, or any other file. Do not run git commands. Do not ask questions; decide and finish.`,
    lessons.length ? `Lessons from earlier files in this run:\n- ${lessons.join("\n- ")}` : "",
    failure ? `The previous attempt failed these checks. Fix them:\n${failure}` : ""
  ].filter(Boolean).join("\n\n");
}

async function convertOnce(file, ctx) {
  const prompt = ctx.promptOverride ?? buildPrompt(file, ctx);
  const args = [
    "-C", config.target,
    "--build-base-model", config.model,
    "--reasoning-effort", config.effort,
    "--mode", "build",
    "--access", "workspace",
    "--no-subagents",
    "--no-memory-auto-save",
    "--prompt-permission-mode", "allow-and-record",
    "--timeout", String(config.convertTimeoutSec),
    "--prompt", prompt
  ];
  const r = await run(config.tirion, args, { cwd: config.target, timeoutMs: (config.convertTimeoutSec + 120) * 1000 });
  const out = `${r.stdout}\n${r.stderr}`;
  const failed = r.code !== 0 || r.timedOut;
  const limited = failed && looksLikeUsageLimit(out);
  const transient = failed && !limited && (r.timedOut || isTransient(out));
  log("converter.done", { file, code: r.code, ms: r.ms, timedOut: r.timedOut, limited, transient, tail: out.slice(-400) });
  return { ok: !failed, limited, transient, waitMs: limited ? parseResetMs(out) : undefined, output: out.slice(-2000) };
}

/**
 * One conversion, with waiting built in: a usage limit sleeps until the reset, and provider stream errors,
 * timeouts and network errors back off and retry. None of these spend an attempt. Returns { aborted: true }
 * only when the time budget runs out while waiting.
 */
export async function convert(file, ctx, { once = convertOnce, wait = waitForReset, nap = napFor } = {}) {
  let transient = 0;
  for (;;) {
    const r = await once(file, ctx);
    if (r.ok) return r;
    if (r.limited) {
      if (!(await wait(r.waitMs, deadlineMs()))) return { ...r, ok: false, aborted: true };
      continue;
    }
    if (r.transient && transient < config.maxTransientRetries) {
      const ms = backoffMs(transient++);
      log("converter.transient-wait", { file, n: transient, seconds: ms / 1000 });
      if (!(await nap(ms, deadlineMs()))) return { ...r, ok: false, aborted: true };
      continue;
    }
    return r;
  }
}

const deadlineMs = () => Number(process.env.NIGHTSHIFT_DEADLINE_MS || 0) || undefined;

/** Sleep ms in slices; false if the time budget ran out meanwhile. */
export async function napFor(ms, deadline) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (deadline && Date.now() > deadline) return false;
    await new Promise((r) => setTimeout(r, Math.min(60_000, end - Date.now())));
  }
  return true;
}

/** Sleep through a usage limit, then let the caller retry without spending an attempt. */
export async function waitForReset(waitMs, deadline) {
  const ms = Math.max(60_000, (waitMs ?? config.usageLimitFallbackMin * 60_000) + 60_000);
  log("usage-limit.wait", { minutes: Math.round(ms / 60000), until: new Date(Date.now() + ms).toISOString() });
  const ok = await napFor(ms, deadline);
  if (ok) log("usage-limit.resume");
  return ok;
}
