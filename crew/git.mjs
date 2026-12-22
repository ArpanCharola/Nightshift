// Git helpers. The crew commits/pushes only accepted source files, and (in separate commits) state/ and runs/.
// Messages are 4-7 words with no trailers. Conversion commits NEVER contain state/ or runs/, so reverting one is clean.
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { config } from "./config.mjs";
import { log } from "./log.mjs";
import { run } from "./proc.mjs";

export async function git(args, { allowFail = false } = {}) {
  const r = await run("git", args, { cwd: config.root, timeoutMs: 5 * 60_000 });
  if (r.code !== 0 && !allowFail) throw new Error(`git ${args.join(" ")} failed (${r.code}): ${(r.stderr || r.stdout).slice(-500)}`);
  return r;
}

export const wordCount = (s) => s.trim().split(/\s+/).length;

export async function preflight() {
  const problems = [];
  const remote = await git(["remote", "get-url", "origin"], { allowFail: true });
  if (remote.code !== 0) problems.push("git remote 'origin' is not configured");
  const tracked = await git(["ls-files", "--", "target/src"], { allowFail: true });
  if (!tracked.stdout.trim()) problems.push("target/src is not committed and pushed yet (SonarCloud and restore need the baseline on main): commit and push the scaffold once by hand");
  if (!config.sonar.token) problems.push("SONAR_TOKEN is not set");
  return problems;
}

/** After a crash a half-done revert may be left behind; drop it so the next git command works. */
export async function cleanGitState() {
  const r = await git(["rev-parse", "--git-path", "REVERT_HEAD"], { allowFail: true });
  const p = r.stdout.trim();
  if (p && existsSync(join(config.root, p))) {
    await git(["revert", "--abort"], { allowFail: true });
    log("git.revert-aborted-after-crash", {});
  }
}

/** Paths changed in the working tree (porcelain), as repo-relative forward-slash paths. */
export async function changedPaths() {
  const r = await git(["status", "--porcelain", "--untracked-files=all"]);
  return r.stdout.split(/\r?\n/).filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, "").replace(/ -> .*$/, ""));
}

export const tsName = (file) => file.replace(/\.js$/, ".ts");

export async function onHead(path) {
  return (await git(["cat-file", "-e", `HEAD:${path}`], { allowFail: true })).code === 0;
}

/** Content of a path on HEAD, or undefined when it is not there. */
export async function showHead(path) {
  const r = await git(["show", `HEAD:${path}`], { allowFail: true });
  return r.code === 0 ? r.stdout : undefined;
}

/** What HEAD says about a file. converted = the .ts is committed and the .js is gone. Anything else is still to do. */
export async function headState(file) {
  const js = await onHead(`target/${file}`);
  const ts = await onHead(`target/${tsName(file)}`);
  return { js, ts, converted: ts && !js };
}

/** Put one source file back exactly as it is on HEAD and remove any .ts twin that is not on HEAD. */
export async function restoreFile(file) {
  if (await onHead(`target/${file}`)) await git(["checkout", "HEAD", "--", `target/${file}`]);
  if (!(await onHead(`target/${tsName(file)}`))) rmSync(join(config.target, tsName(file)), { force: true });
}

export async function head() {
  return (await git(["rev-parse", "HEAD"])).stdout.trim();
}

/** Commit exactly these paths and nothing else. Returns the sha, or undefined when there is nothing to commit. */
export async function commitPaths(paths, message) {
  if (wordCount(message) < 4 || wordCount(message) > 7) throw new Error(`commit message must be 4-7 words: "${message}"`);
  await git(["add", "-A", "--", ...paths]);
  const staged = await git(["diff", "--cached", "--quiet", "--", ...paths], { allowFail: true });
  if (staged.code === 0) return undefined;
  await git(["commit", "-m", message, "--", ...paths]);
  const sha = await head();
  log("git.commit", { sha, message });
  return sha;
}

/** The conversion of one file: its .js and .ts only. Never state/ or runs/. */
export const commitConversion = (file, message) => commitPaths([`target/${file}`, `target/${tsName(file)}`], message);

/** State and logs go in their own commit. */
export async function commitState(message) {
  const paths = ["state", "runs"].filter((p) => existsSync(join(config.root, p)));
  if (!paths.length) return undefined;
  // Key files (Omega memory keys) are never staged, whatever .gitignore says.
  return commitPaths([...paths, ":(exclude,glob)**/*.key"], message);
}

export async function push() {
  await git(["push", "origin", `HEAD:${config.branch}`]);
  log("git.push", { branch: config.branch });
}

/** Revert commits (newest first) in one revert commit. Only source commits are ever reverted. */
export async function revertCommits(shas, message) {
  if (wordCount(message) < 4 || wordCount(message) > 7) throw new Error(`commit message must be 4-7 words: "${message}"`);
  try {
    await git(["revert", "--no-commit", ...shas]);
    await git(["commit", "-m", message]);
  } catch (e) {
    await git(["revert", "--abort"], { allowFail: true });
    throw e;
  }
  const sha = await head();
  log("git.revert", { sha, message, reverted: shas });
  return sha;
}
