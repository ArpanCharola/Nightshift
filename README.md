# TypeScript Migration Night Crew

Omega agents that convert [validator.js](https://github.com/validatorjs/validator.js) (copied into `target/`, MIT, attribution kept in `target/LICENSE`) to strict TypeScript, one file at a time, unattended for 6+ hours.

## How it works

One Omega workflow graph (`crew/workflow.mjs`): `plan` -> for each file (leaf files first) separate nodes `Converter -> Checker` (up to 3 attempts) `-> Lander -> Reporter` -> `polish` -> `report`. Each node is a checkpointed handoff, saved in `state/files/<file>.json`.

| Role | Where | Job |
| --- | --- | --- |
| Planner | `crew/planner.mjs` | Orders files by imports, leaves first. Saved once in `state/plan.json`. |
| Converter | `crew/converter.mjs` | One headless `tirion --prompt` per file: `claude-sonnet-5-5`, medium effort, `--no-subagents`, edits only inside `target/`. |
| Checker | `crew/checker.mjs`, `crew/sonar.mjs` | `tsc` strict, all 323 tests (after a rebuild), `eslint-plugin-sonarjs`; then commit + push and read the SonarQube Cloud gate and new issues for that commit. |
| Reporter | `crew/reporter.mjs` | `runs/REPORT.md`, built from the step logs. |

A file is accepted only if every check ran and the conversion **adds** no issues: eslint-plugin-sonarjs counts per rule are compared with the original `.js` (from HEAD), and SonarCloud issues per rule with those the `.js` had. A failing quality gate caused by inherited code is logged and reported with the failing conditions, not hidden. After a failure the file retries twice (3 attempts), then is restored with the reason recorded. A SonarCloud failure triggers one fix round, then a revert of the source commits only. Conversion commits never contain `state/` or `runs/`; those are committed separately.

Surviving the night: usage limits, provider stream errors, timeouts and network errors wait (backoff) and retry without using an attempt. An exception in one file rejects that file and the run goes on. `npm run crew` runs a supervisor that restarts the crew after a crash (it resumes from its checkpoint); `npm run crew:once` runs it unsupervised. After a kill, a `.ts` that is not on HEAD is restored and redone; a commit that was pushed but not yet judged is verified on resume. Lessons from failures go into omega-memory (`state/lessons.json`) and are fed to later files.

If files finish before `RUN_HOURS` (7), the polish phase keeps fixing open SonarCloud issues.

## Durability

- Omega checkpoint store: `state/workflow-runs.json` (thread `nightshift`).
- Omega durable tool journal: `state/tool-journal.jsonl`.
- Kill it and run `npm run crew` again: it resumes at the last saved node; finished files are not redone.
- Every step is a timestamped line in `runs/run-*.jsonl` (not git-ignored).
- Claude usage limit: the crew sleeps until the reset (or `USAGE_LIMIT_FALLBACK_MIN`), then retries without spending an attempt.
- It never asks a question during a run. One heavy process at a time.

## Setup

1. Node 24. `npm install`, then `cd target && npm install`.
2. Commit and push the scaffold to `main` once by hand (the crew checks that `target/src` is on `origin`).
3. In SonarQube Cloud, import `ArpanCharola_Nightshift` with automatic analysis on. Create a token.
4. `copy .env.example .env` and set `SONAR_TOKEN`.
5. `npm run plan` previews the order. `npm run crew` starts the run.

The crew commits and pushes only during a run: accepted files, `state/` and `runs/`, with 4-7 word messages.

## SonarQube: what is checked per file

- Locally, before pushing: `eslint-plugin-sonarjs` (a subset of Sonar's JS/TS rules), `tsc`, tests.
- On SonarQube Cloud, after pushing: the quality gate and new-code issues of that commit's analysis, read from the web API. Tests are marked in `.sonarcloud.properties`.
- Not possible per file before pushing without a server: the full Sonar rule set and gate.

## Built with

Claude Code was used as a helper to write and review this project.

## Tests

`npm test` runs the crew unit tests, including ones that use a temporary git repo (revert, resume, baseline comparison).

MIT licensed, see `LICENSE`.
