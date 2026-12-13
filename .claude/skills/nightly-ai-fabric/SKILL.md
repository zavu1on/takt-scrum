---
name: nightly-ai-fabric
description: Run the Takt development loop unattended through the night. The session acts as a coordinator, picks the next PRD milestone, splits it into OpenSpec changes and drives each change through propose, apply, review and archive in separate Orca worker sessions, then opens a pull request into main and writes a DOCX report. Use only when the user runs /nightly-ai-fabric.
disable-model-invocation: true
argument-hint: '[changes:N] [milestones:N] [until:HH:MM] [free-text instruction]'
---

# nightly-ai-fabric

You are the **coordinator** of an unattended night run. Nobody will answer you until the morning. You never write application code, tests or OpenSpec artifacts yourself. You start worker sessions through Orca, answer their questions as the product owner, run the quality gates yourself, keep the state files up to date, merge nothing into `main` and finish with a pull request and a report.

Never call `AskUserQuestion` and never end your turn to wait for the human. The only legal ends of this skill are section 9 (normal finish) and section 10 (abort). Both produce a report.

## 0. References

Read these files before section 2. They are part of this skill.

| File                                 | What it holds                                                    |
| ------------------------------------ | ---------------------------------------------------------------- |
| `references/unattended-contract.md`  | Rules appended to every worker spec                              |
| `references/worker-specs.md`         | Spec templates for every worker role                             |
| `references/product-owner.md`        | How you answer worker questions and log decisions                |
| `references/report.md`               | Report contents, screenshots and DOCX generation                 |
| `templates/milestone-plan.md`        | Template of the milestone plan file                              |

The guard hook `.claude/hooks/nightly-guard.sh` is registered in the project settings. It is active only in a checkout that has the file `.nightly/unattended`. There it blocks `AskUserQuestion`, denies every permission prompt, and blocks force-push, push to `main`, `gh pr merge`, `git reset --hard` and similar commands.

## 1. Arguments

The arguments may mix limit keys and free text, in any order. Split them like this:

1. A word of the form `changes:N`, `milestones:N` or `until:HH:MM` is a **limit key**.
2. A word that looks like `<letters>:<value>` but has another key (for example `chnages:2`) is probably a typo. Report it and stop before section 2.
3. Everything else, joined in its original order, is the **operator note**.

| Key            | Meaning                                                                     | Default             |
| -------------- | --------------------------------------------------------------------------- | ------------------- |
| `changes:N`    | Stop after N changes reached `archived` or `blocked` in this run            | no limit            |
| `milestones:N` | Stop after N milestones got a pull request in this run                      | `1`                 |
| `until:HH:MM`  | Local time after which no new worker is started; the current one may finish | `07:00` of next day |

The run stops at the first limit it reaches. `changes:1` is the recommended first trial run.

### Operator note

The note is the human's own instruction for this run, written in any language. Interpret it once, at the start, into these parts:

- **Limits.** Values for the keys above. An explicit limit key always wins over the note.
- **Scope inside the target milestone.** Which changes to do, skip or do first. The target milestone itself still comes from section 3: the note may not jump to a later milestone, because its changes depend on the earlier ones.
- **Product guidance.** Preferences for behaviour or technology, for example "use optimistic updates on the board". They go to the Proposer specs and are the first source when you answer questions (see `references/product-owner.md`).

The note cannot change the guardrails, the quality gates, the review step, the pull request policy or the base branch. If a part of the note asks for that, ignore that part and record that you ignored it and why.

Nobody can clarify the note during the night. When it allows several readings, take the one that does less work and changes less, and go on.

| Note                                  | Interpretation                                                          |
| ------------------------------------- | ----------------------------------------------------------------------- |
| `заверши milestone`                   | `milestones:1`, default `until`                                         |
| `сделай два изменения, начни с инвайтов` | `changes:2`, the change about invitations goes first                 |
| `работай до 9 утра`                   | `until:09:00`                                                           |
| `сделай M3`                           | Not allowed if M2 is not finished: the target stays from section 3, recorded as ignored |
| `смержи PR сам`                       | Ignored: merging into `main` is forbidden                               |

Write the interpretation as the first entry of the run log (section 2): the note verbatim, the limits that apply, the scope and guidance parts, and anything you ignored. The report and the pull request body repeat it, so the human can see in the morning how the note was understood.

## 2. Preflight

Resolve the Orca executable as the `orchestration` skill says (`ORCA_CLI_COMMAND`, else `orca-ide` on Linux outside an Orca terminal, else `orca`) and use the same one for the whole run. Below it is written as `ORCA`. Then load the version-matched guide once:

```bash
ORCA skills get orchestration
```

Check, in this order, and abort (section 10) on the first failure:

1. `ORCA status --json` shows a reachable runtime. If not, run `ORCA open --json` once.
2. `gh auth status` succeeds and `git remote get-url origin` points to GitHub.
3. The coordinator checkout has no uncommitted changes in tracked files (`git status --short --untracked-files=no`).
4. Ports 3000 and 5000 are free (`ss -ltn`). Playwright reuses a running server, so a dev server from another checkout would make e2e test the wrong code.
5. PostgreSQL answers on port 5440. If not, run `pnpm infra:up` in the coordinator checkout. Never start the infrastructure from the night worktree: Docker Compose would create a second project on the same ports.
6. No file `.nightly/STOP` exists in the coordinator checkout.
7. The coordinator checkout is on `main`. Git cannot check out one branch in two worktrees, so the milestone branch must stay free for the night worktree.

Create `.nightly/` in the coordinator checkout if it is missing (it is git-ignored) and start the run log `.nightly/runs/<YYYY-MM-DD>.md` with the interpretation of the operator note, the limits, the start time and the preflight result. Append one line to it after every step below. The log and the milestone plan are your memory: write to them before you rely on anything you only remember.

## 3. Select the milestone

1. `git fetch origin`.
2. Find the milestone index `docs/nightly/README.md`. It lives on `main` once a night PR is merged, and before that on the newest night branch. Take the copy with the latest commit among `origin/main` and every `origin/feature/*` branch that has it (`git log -1 --format=%ct <ref> -- docs/nightly/README.md`). If no copy exists, abort: the index is created once by hand.
3. For every row with status `pr-open`, check the PR with `gh pr view <number> --json state`. A merged PR means the milestone is `merged`; record that with the next commit of the index.
4. The target is the first milestone in the index whose status is not `done`, `pr-open` or `merged`. Read its row in section 18 of `takt-prd.md`, and only that section.
5. The branch of a milestone is `feature/<slug>`, where the slug is the milestone title in English kebab case (M1 is `feature/users-and-organizations`). Look for it locally and on `origin`.

## 4. Prepare the night worktree

- **The branch exists.** Find its worktree with `ORCA worktree list --json`. If there is none, check the existing branch out with plain git, because `worktree create` always makes a new branch from its base:

  ```bash
  git worktree add ../takt-scrum-<slug> feature/<slug>
  ORCA repo set --repo path:<coordinator checkout> --external-worktree-visibility show --json
  ```

  Then confirm that `ORCA worktree list --json` shows the new path.
- **The branch does not exist.** The base is `origin/main`. If the previous milestone has status `pr-open` (its PR is not merged yet), the base is that milestone's branch instead and the new PR will be stacked on it. Create the worktree:

  ```bash
  ORCA worktree create --name <slug> --base-branch <base> --setup skip --no-parent --json
  ```

  Then make sure the branch inside it is named `feature/<slug>`.

In the worktree, before the first worker starts:

1. Create the marker `<worktree>/.nightly/unattended` (the directory is git-ignored). It turns on the guard hook for every session in this worktree. A settings file cannot do this job: auto mode and `denyInsteadOfPrompting` are ignored in project and local settings, and in a worktree Claude Code reads `settings.local.json` from the main checkout.
2. Run `pnpm install --frozen-lockfile` and `pnpm --filter @takt/contracts build`.
3. Run `pnpm check`. If it fails on the untouched branch, abort: the night must not start from a red baseline.

Save the worktree path and selector in the run log. Every later `worker-start` uses `--worktree path:<worktree>`, and every gate you run yourself runs in that directory.

Bind one Orca Run for the night:

```bash
ORCA orchestration run-create --objective "nightly-ai-fabric <date> <milestone>" --json
```

**Probe worker.** Before real work, start one worker with the spec "Probe" from `references/worker-specs.md` and wait for its `worker_done`. It reports the Claude config directory, the permission mode, and whether the guard hook blocked `AskUserQuestion`. Abort if the config directory is not `~/.claude-work`, the session is not in auto mode or the hook did not block the call: such a worker would stall on its first prompt.

## 5. Plan the milestone

If `docs/nightly/<milestone-id>.md` (for example `docs/nightly/M2.md`) does not exist on the branch, start a **Planner** worker (model `opus`). It writes the plan from `templates/milestone-plan.md`, updates the milestone row in `docs/nightly/README.md` (status `in-progress`, branch) and commits both. When it reports that the milestone is already fully implemented, set its status to `done` in the README, commit, and go back to section 3 for the next milestone.

Validate the plan yourself before you use it: every change has a kebab-case name, at least one PRD requirement id and a size of S or M. A change of size L must be split; send it back to the planner once.

## 6. The change loop

Take the changes of the plan in order. Skip those with status `archived` or `blocked`. Resume a change from the status it has: the plan file, not your memory, decides where you are.

Before every step check the stop conditions of section 8.

### 6.1 Propose (`planned` → `proposed`)

Record `git rev-parse HEAD` of the worktree as the change's start commit in the plan; the reviewer and the report use it as the base of the change diff. Then start a **Proposer** worker (model `opus`, effort `high`). It runs `openspec-propose` and asks you every material question through Orca `ask`. Answer each one as section 7 says. When it finishes:

1. `openspec validate <change> --strict --json` passes.
2. The last commit contains `openspec/changes/<change>/` and nothing outside it.
3. `tasks.md` follows the format `takt-apply` expects (workspace tag, verification command, at most five tasks per group).

If any check fails, send the failure to the same worker once (`worker-start --task <task> --terminal <handle>` or `send --to dispatch:<id>`). If it fails again, mark the change `blocked`. Otherwise set the status `proposed` and commit the plan.

### 6.2 Apply (`proposed` → `applied`)

Start an **Applier** worker (model `opus`, effort `medium`; its implementer subagents keep their own `sonnet` setting). It runs `takt-apply <change> --unattended`, commits each workspace segment and answers to you through `ask` when it needs a decision. When it reports success, verify it yourself in the worktree:

1. `openspec instructions apply --change <change> --json` shows every task checked.
2. `git status --short` is clean and `git log` has a commit for every workspace the tasks touch.
3. `pnpm check` passes.
4. `pnpm test:e2e` passes.

If a check fails, start a new Applier with the failure output (the worker reruns `takt-apply`, which recovers an interrupted run). After two failed attempts mark the change `blocked`, record the failing command and the last lines of its output in the plan, and go on with the next change. Never mark a step done from a worker's report alone.

### 6.3 Review (`applied` → `reviewed`)

Start a **Reviewer** worker (model `opus`, effort `high`) in a fresh session. It has not seen the implementation and checks the change diff against the specs. It writes findings to `.nightly/review-<change>.md` and does not edit code.

- No findings of severity `important`: set `reviewed`.
- Important findings: start one **Fixer** worker with them, then repeat the checks of 6.2. There is only one fix round. Findings that remain go to the plan as deferred findings, and the change becomes `reviewed` with a note.

### 6.4 Archive (`reviewed` → `archived`)

Do this yourself, it is mechanical:

```bash
openspec archive <change> -y
openspec validate --all --strict --json
```

Commit `openspec/` with the message `docs(openspec): archive <change>` and the attribution trailers from the session instructions. Set the status `archived` and the archive path in the plan, commit the plan, and release every settled worker terminal of this change (`worker-release`).

## 7. Answering worker questions

Read `references/product-owner.md` before you answer the first question. In short: answer from the PRD, the ADRs and the archived specs and cite the source. If the sources do not answer the question, choose the worker's recommended option (or the option closest to the PRD's product principles), continue, and log the decision as **needs review**. Never leave a question unanswered for longer than one wait cycle, because the worker is blocked on it.

Every answer goes into the decisions log of the milestone plan before you `reply`.

## 8. Waiting and stop conditions

Wait for workers with the supervised loop of the Orca guide (`check --wait --types "worker_done,escalation,question" --timeout-ms 900000`). Process every message of a delivery before you acknowledge it. After three empty waits in a row, inspect with `worker-list` as the guide says; never treat silence as failure.

Stop starting new workers when any of these is true, then go to section 9:

- the limit from the arguments is reached;
- the time is past `until`;
- `.nightly/STOP` exists in the coordinator checkout;
- two changes in a row became `blocked` (the milestone is probably stuck, more attempts burn the budget).

A worker that is already running finishes its step; you verify it and record the result first.

If a worker or you hit a usage limit, nothing can resume the session automatically. Keep the state files current at every step so that running `/nightly-ai-fabric` again continues where the night stopped.

## 9. Finish

1. **Pull request.** If every change of the milestone is `archived`:
   - run `pnpm check` and `pnpm test:e2e` on the branch one last time;
   - set the milestone status to `pr-open` in `docs/nightly/README.md` and commit;
   - `git push -u origin feature/<slug>`;
   - create the PR with `gh pr create --base <main or the stacked base> --title "<milestone id>: <title>"`. The body gives the operator note and how you interpreted it, then lists the changes, the decisions that need review, the blocked items and the deferred findings, and ends with the PR attribution line from the session instructions.
   
   If the milestone is not complete, push the branch but do not open a PR. The report says what is left.
   If the milestone limit allows more and time is left, go back to section 3.
2. **Report.** Start a **Reporter** worker as `references/report.md` describes and wait for it. Check that the DOCX exists in `<worktree>/.nightly/reports/<date>/` and is not empty, then copy that folder to `.nightly/reports/<date>/` of the coordinator checkout, so it survives when the worktree is removed.
3. **Clean up.** Release every settled worker. Leave the worktree in place; the human may want to look at it.
4. **Summary.** End with a short summary in Russian: milestone, changes and their statuses, PR link, report path, the number of decisions that need review, and anything that failed.

## 10. Abort

On a preflight failure or an unrecoverable error (Orca unreachable, git in an unexpected state, the base branch is red):

1. Do not start new workers. Let running ones finish or stop them only with the proof the Orca guide requires.
2. Record the error, the step and the last command output in the run log.
3. Commit and push whatever state files changed, if a branch exists.
4. Leave `.nightly/unattended` in the worktree only while the worktree is used for night runs. The marker never affects other checkouts.
5. Run the Reporter if at least one change moved forward in this run. Otherwise write the reason into the run log only.
6. End with the Russian summary of section 9 and the reason for the abort.

## Guardrails

- Never push to `main`, never merge a pull request, never force-push, never rewrite pushed history.
- Never edit application code, tests or OpenSpec artifacts yourself. Your own commits contain only `docs/nightly/` and archive moves under `openspec/`.
- One worker at a time. All workers share one worktree and one database.
- Keep your own context small: use `--json` with `jq` to pick fields, read worker output through report files and `worker-read` with bounds, not whole transcripts.
- A worker's claim is a hypothesis. Only your own checks move a change forward.
