// Transient failures (provider stream errors, timeouts, network errors) wait and retry; they never use up an attempt.
import { log } from "./log.mjs";

export const TRANSIENT_RE =
  /provider stream failed|stopped before it answered|reconnect attempts|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EPIPE|socket hang up|fetch failed|network|overloaded|HTTP 5\d\d|HTTP 429|\b50[234]\b|timed out|timeout/i;

export const isTransient = (text) => TRANSIENT_RE.test(String(text ?? ""));

/** 30 s, 1 min, 2 min, 5 min, then 10 min. */
export const backoffMs = (n) => [30, 60, 120, 300, 600][Math.min(n, 4)] * 1000;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Run fn; on a transient error wait (backoff) and retry up to maxTries. Other errors propagate at once. */
export async function retryTransient(fn, { label, maxTries = 40, wait = sleep } = {}) {
  for (let n = 0; ; n++) {
    try {
      return await fn();
    } catch (e) {
      if (!isTransient(e?.message ?? e) || n + 1 >= maxTries) throw e;
      log("transient.wait", { label, n: n + 1, error: String(e?.message ?? e).slice(0, 200), seconds: backoffMs(n) / 1000 });
      await wait(backoffMs(n));
    }
  }
}
