# TypeScript Migration Night Crew

A small team of AI agents that turns a JavaScript project into strict TypeScript while you sleep, one file at a time, and keeps a file only if it passes every check.

We ran it on [validator.js](https://github.com/validatorjs/validator.js) (MIT, copied into `target/`, licence kept in `target/LICENSE`).

## Results (night of 23 December 2026, IST)

| | |
|---|---|
| Files converted | **108 of 114** |
| Files left as JavaScript | 6 |
| Extra type review | 21 files tightened, 87 left as they were |
| Tests | 323 of 323 pass |
| SonarQube Cloud quality gate | [Passing on `main`](https://sonarcloud.io/project/overview?id=ArpanCharola_Nightshift) |

The 6 files that were not converted:

| File | Why |
|---|---|
| `alpha.js` | SonarQube flagged regex characters that are intentional |
| `toString.js` | Operator mistake: two copies of the crew were running and their pushes clashed |
| `isDataURI.js` | Windows blocked saving a progress file |
| `isDate.js`, `isEmpty.js`, `isStrongPassword.js` | The Tirion run failed, mostly from dropped connections |

## About the 6-hour run: not fully met

The logs cover **01:06 to 08:04**, about 7 hours, but the crew was **not** left untouched for that whole time. The longest stretch without a restart is **03:01 to 08:04 (5 hours 4 minutes)**.

| Time | What happened |
|---|---|
| 01:06 | First run starts |
| 01:16 | Killed on purpose, to test resume |
| 01:28 | Restarted to add the type review. The old copy did not stop, so two ran until 01:29 |
| 01:30 | Restarted as a single copy |
| 03:01 | Restarted to limit retries, because one file kept dropping the connection |
| 08:04 | Finished |

An earlier attempt failed because the crew could not find Tirion. A local key file was pushed during it, so those commits were removed from history and the key was thrown away.

The first five files in `runs/` (before 01:00) are output from unit tests, not real runs.

## The agents

The work is one Omega workflow. Each arrow is a saved handoff.

`Planner -> Converter -> Checker -> Lander -> Reporter`, then a polish step and a final report.

| Agent | What it does | Code |
|---|---|---|
| Planner | Orders the files so that the ones others depend on come first | `crew/planner.mjs` |
| Converter | Asks Tirion to convert one file | `crew/converter.mjs` |
| Checker | Runs the TypeScript check, the tests and Sonar's lint rules | `crew/checker.mjs` |
| Lander | Commits, pushes and waits for SonarQube Cloud's verdict | `crew/migrate.mjs`, `crew/sonar.mjs` |
| Reporter | Writes the morning report, [`runs/REPORT.md`](runs/REPORT.md) | `crew/reporter.mjs` |

After the last file, the polish step fixes any open SonarQube issues, then reviews the types in each converted file once.

### When is a file accepted?

Only if the type check and all tests pass, and the new TypeScript file adds no Sonar issues compared with the JavaScript it replaced. A check that cannot run counts as a failure. A file gets up to 3 attempts. If SonarQube rejects it after it was pushed, the commit is reverted.

## Resume after a crash

Progress is saved in `state/` after every step:

- `state/workflow-runs.json`: Omega checkpoints
- `state/tool-journal.jsonl`: Omega tool journal
- `state/files/`: one record per file

Start the crew again and it carries on. Finished files are not redone, and a half-converted file is restored and redone. In our 01:16 test the crew was killed while converting `assertString.js`; after the restart it finished that file without redoing the two before it.

## How to run it

You need Node 24 or newer, git, [Tirion](https://tirioncode.com/docs) installed and signed in to a model, and a SonarQube Cloud project with automatic analysis switched on. It was built and tested on Windows.

**Use your own fork: the crew commits and pushes to `main` by itself.**

1. Fork and clone this repo, then install:
   ```
   npm install
   cd target
   npm install
   cd ..
   ```
2. Copy `.env.example` to `.env` and set `SONAR_TOKEN` and `SONAR_PROJECT_KEY` (your own project).
3. This repo already holds a finished run. To start over, put the JavaScript back and clear the saved progress:
   ```
   git rm -r -q target/src state runs
   git checkout a64bfde -- target/src state/plan.json
   git commit -m "Reset to JavaScript starting point"
   git push
   ```
4. Start it:
   ```
   npm run crew
   ```
5. To test resume, close the terminal in the middle of a file, then run `npm run crew` again.

Run only one copy at a time. Do not edit the folder while it runs.

| Setting in `.env` | Meaning | Default |
|---|---|---|
| `RUN_HOURS` | Time budget, counted from the first start | 7 |
| `MAX_ATTEMPTS` | Attempts per file | 3 |
| `MAX_TRANSIENT_RETRIES` | Retries after a dropped connection (we lowered it to 3 during the run) | 40 |
| `TIRION_BIN` | Full path to Tirion, if it is not found | |

`npm run plan` shows the file order without changing anything. `npm test` runs the crew's own tests.

## SonarQube

The default "Sonar way" quality gate is used and was not changed. Before the run, Tirion fixed reliability issues that came with validator.js. Five remaining findings were reviewed by hand in SonarQube: 4 accepted (intentional regex characters) and 1 marked as a false positive.

## Tools used

- **Tirion** (main build tool): wrote the crew, fixed it, and did every file conversion.
- **Future AGI Omega**: runs the workflow, checkpoints, tool journal and memory.
- **SonarQube Cloud**: the judge of every pushed conversion.
- **Claude Code** (helper): reviewed the code, wrote the fix requests given to Tirion, and started, stopped and watched the run.

## Licence

MIT, see `LICENSE`. The code under `target/` is validator.js by Chris O'Hara and contributors, also MIT licensed; its own notice is kept in `target/LICENSE`.
