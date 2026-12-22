// Finds the Tirion executable and proves it starts before the crew touches any file.
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { run } from "./proc.mjs";

/**
 * TIRION_BIN if set, else `tirion` on PATH, else %LOCALAPPDATA%\Programs\tirion\tirion.exe.
 * Returns { bin, source, tried }; source is "none" when nothing was found (bin is then the bare name, which will fail preflight).
 */
export function resolveTirion({ env = process.env, platform = process.platform, exists = existsSync } = {}) {
  const tried = [];
  if (env.TIRION_BIN) return { bin: env.TIRION_BIN, source: "TIRION_BIN", tried: [`TIRION_BIN=${env.TIRION_BIN}`] };
  const win = platform === "win32";
  const names = win ? ["tirion.exe", "tirion.com"] : ["tirion"];
  const dirs = String(env.PATH ?? env.Path ?? "").split(delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = join(dir, name);
      if (exists(candidate)) return { bin: candidate, source: "PATH", tried };
    }
  }
  tried.push("`tirion` on PATH");
  if (win && env.LOCALAPPDATA) {
    const fallback = join(env.LOCALAPPDATA, "Programs", "tirion", "tirion.exe");
    if (exists(fallback)) return { bin: fallback, source: "LOCALAPPDATA", tried };
    tried.push(fallback);
  }
  return { bin: "tirion", source: "none", tried };
}

/** Runs `<tirion> --version`. Returns a problem message, or undefined when Tirion starts and exits 0. */
export async function tirionProblem(resolved, { runner = run } = {}) {
  const how = `TIRION_BIN, then \`tirion\` on PATH, then %LOCALAPPDATA%\\Programs\\tirion\\tirion.exe`;
  const r = await runner(resolved.bin, ["--version"], { timeoutMs: 30_000 });
  if (r.spawnError) {
    return `Tirion cannot be started (${resolved.bin}): ${r.spawnError}. Looked in: ${how}. Set TIRION_BIN to the full path of tirion.exe.`;
  }
  if (r.code !== 0 || r.timedOut) {
    return `\`${resolved.bin} --version\` failed (exit ${r.code}${r.timedOut ? ", timed out" : ""}): ${`${r.stdout}\n${r.stderr}`.trim().slice(-300)}`;
  }
  return undefined;
}
