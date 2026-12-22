// One heavy child process at a time: every spawn goes through this queue.
import { spawn } from "node:child_process";

let tail = Promise.resolve();

export function run(command, args, { cwd, timeoutMs = 0, input } = {}) {
  const job = tail.then(() => spawnOnce(command, args, { cwd, timeoutMs, input }));
  tail = job.catch(() => {});
  return job;
}

function spawnOnce(command, args, { cwd, timeoutMs, input }) {
  return new Promise((resolvePromise) => {
    const started = Date.now();
    const child = spawn(command, args, { cwd, shell: false, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let spawnError;
    let settled = false;
    const settle = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({ code: code ?? -1, stdout, stderr, timedOut, ms: Date.now() - started, spawnError });
    };
    const timer = timeoutMs ? setTimeout(() => { timedOut = true; killTree(child); }, timeoutMs) : undefined;
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    // A process that could not even start (ENOENT, EACCES, ...) is reported as spawnError, never as an ordinary failure.
    child.on("error", (e) => {
      if (child.pid === undefined) spawnError = `${e.code ?? "error"}: ${e.message}`;
      stderr += `\nspawn error: ${e.message}`;
      if (spawnError) settle(-1);
    });
    child.on("close", settle);
    child.stdin.on("error", () => {});
    child.stdin.end(input ?? "");
  });
}

function killTree(child) {
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true });
  else child.kill("SIGKILL");
}

// Windows needs the .cmd shims for npm-installed tools, run through cmd.exe.
export const bin = (name) => (process.platform === "win32" ? `${name}.cmd` : name);
export function runNpm(args, opts) {
  return process.platform === "win32" ? run("cmd.exe", ["/d", "/s", "/c", "npm.cmd", ...args], opts) : run("npm", args, opts);
}
export function runNpx(args, opts) {
  return process.platform === "win32" ? run("cmd.exe", ["/d", "/s", "/c", "npx.cmd", ...args], opts) : run("npx", args, opts);
}
