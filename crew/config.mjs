// Shared configuration. Everything tunable comes from the environment (see .env.example).
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveTirion } from "./tirion.mjs";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Minimal .env loader: no dependency, never overrides variables already set in the shell.
const envFile = join(ROOT, ".env");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
}

// Omega encrypts its run store with OMEGA_STORE_KEY. Without one, make a local key file (git-ignored) so resume works.
if (!process.env.OMEGA_STORE_KEY) {
  const keyFile = join(ROOT, ".omega-store.key");
  if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(32).toString("base64"), { mode: 0o600 });
  process.env.OMEGA_STORE_KEY = readFileSync(keyFile, "utf8").trim();
}

const num = (name, fallback) => (process.env[name] ? Number(process.env[name]) : fallback);

const tirionLocation = resolveTirion();

export const config = {
  root: ROOT,
  target: join(ROOT, "target"),
  runsDir: process.env.NIGHTSHIFT_RUNS_DIR || join(ROOT, "runs"),
  stateDir: process.env.NIGHTSHIFT_STATE_DIR || join(ROOT, "state"),
  // Transient failures (provider stream, timeout, network) wait and retry this many times per call, without using an attempt.
  maxTransientRetries: num("MAX_TRANSIENT_RETRIES", 40),
  tirion: tirionLocation.bin,
  tirionLocation,
  model: process.env.TIRION_MODEL || "claude-sonnet-5-5",
  effort: process.env.TIRION_EFFORT || "medium",
  convertTimeoutSec: num("CONVERT_TIMEOUT_SEC", 1500),
  maxAttempts: num("MAX_ATTEMPTS", 3), // first try + two retries
  expectedTests: num("EXPECTED_TESTS", 323),
  // The crew stops converting/polishing after this long and writes the report.
  budgetHours: num("RUN_HOURS", 7),
  usageLimitFallbackMin: num("USAGE_LIMIT_FALLBACK_MIN", 30),
  branch: process.env.GIT_BRANCH || "main",
  sonar: {
    host: process.env.SONAR_HOST_URL || "https://sonarcloud.io",
    token: process.env.SONAR_TOKEN || "",
    projectKey: process.env.SONAR_PROJECT_KEY || "ArpanCharola_Nightshift",
    waitMin: num("SONAR_WAIT_MIN", 20),
    pollSec: num("SONAR_POLL_SEC", 20)
  }
};
