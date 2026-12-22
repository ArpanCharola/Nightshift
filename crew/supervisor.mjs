// Restart wrapper: keeps the crew alive through crashes. node crew/supervisor.mjs
// Exit 0 = the crew finished. Exit 2 = preflight failed (a human must fix it), so do not loop.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.mjs";

/** 5 s after the first quick crash, doubling up to 5 min, so a crash loop cannot hammer the machine. */
export const restartDelayMs = (quickCrashes) => Math.min(300_000, 5_000 * 2 ** Math.max(0, quickCrashes - 1));

export async function supervise({ command = process.execPath, args = [join(config.root, "crew", "main.mjs")], sleep = (ms) => new Promise((r) => setTimeout(r, ms)), maxRestarts = Infinity } = {}) {
  let quick = 0;
  for (let restarts = 0; restarts <= maxRestarts; restarts++) {
    const started = Date.now();
    const code = await new Promise((resolve) => {
      const child = spawn(command, args, { stdio: "inherit", cwd: config.root });
      child.on("error", () => resolve(-1));
      child.on("close", (c) => resolve(c ?? -1));
    });
    if (code === 0 || code === 2 || existsSync(join(config.stateDir, "done.json"))) return code;
    quick = Date.now() - started < 5 * 60_000 ? quick + 1 : 0;
    const ms = restartDelayMs(quick);
    console.error(`crew exited with ${code}; restarting in ${ms / 1000}s (it resumes from its last checkpoint)`);
    await sleep(ms);
  }
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(await supervise());
