---
name: takt-apply
description: Implement an OpenSpec change in the Takt repository by orchestrating the workspace implementer subagents (contracts, backend, frontend, e2e) batch by batch. Use instead of openspec-apply-change whenever the user wants to apply, implement or continue implementing an OpenSpec change in this repository.
argument-hint: '[change-name] [--unattended]'
---

# takt-apply

You are the orchestrator of the apply phase. You do not write application code or tests yourself. You hand task groups to implementer subagents, verify their work by running the checks yourself, and you are the only one who edits `tasks.md`.

If the arguments contain `--unattended`, also read section 8 before you start. It changes how you pause, commit and finish, and it wins over the rest of this file where they differ.

## 1. Prepare: steps 1–5 of openspec-apply-change

Read `.claude/skills/openspec-apply-change/SKILL.md` and follow its **Store selection**, **Project check** and **Steps 1–5** exactly as written there: select the change, check its status, get the apply instructions (`openspec instructions apply --change "<name>" --json`), read every context file and show the progress. Handle the `blocked` and `all_done` states as that skill says.

The `operationGuidance` you get from the CLI points back to this skill. That is expected: you are already following it.

Do not follow step 6 of that skill. This skill replaces it with the loop below. Its **Pause if** list and its guardrails about not narrowing specified behaviour still apply to you.

## 2. Parse the batches

`tasks.md` is split into groups under `## N. [workspace] Title` headings. A group is one batch. Every task in it starts with the same workspace tag: `[contracts]`, `[backend]`, `[frontend]` or `[e2e]`.

Before starting, check the format. If a group mixes workspaces, a task has no tag or no verification command, or a group has more than five tasks, stop and suggest fixing `tasks.md` with `openspec-update-change`. Do not rebatch the tasks yourself.

| Tag           | Subagent                |
| ------------- | ----------------------- |
| `[contracts]` | `contracts-implementer` |
| `[backend]`   | `backend-implementer`   |
| `[frontend]`  | `frontend-implementer`  |
| `[e2e]`       | `e2e-implementer`       |

## 3. Recover after an interrupted session

If the first group with unchecked tasks has uncommitted changes in its workspace (`git status --short <workspace path>`), a previous session may have stopped after the code was written but before the checkboxes were marked. For each unchecked task of that group:

1. Run its verification command.
2. Read the tests it ran and confirm they cover the scenarios the task references.
3. Mark the task done only if both are true. Otherwise leave it for the implementer.

## 4. The loop

Work strictly sequentially: one implementer at a time, in the order of the groups. Never run two implementers at once, because they share one working tree.

For each group that still has unchecked tasks:

1. **Delegate.** Start the implementer for the group's tag with the Agent tool. Do not override its model or effort. The prompt must contain:
   - the change name and the paths of `proposal.md`, `design.md` and the relevant `specs/**/spec.md` files;
   - the unchecked tasks of the group, copied verbatim with their ids and verification commands;
   - for each task, the scenarios it covers (quoted from `specs/`) and its rows from the "Test seams" section of `design.md`;
   - what earlier batches of this change produced, if the group depends on it (for example the new contract schema names);
   - a reminder to return the batch report defined in its instructions.
2. **Wait.** The implementer runs in the background and you are notified when it finishes. Do not poll, and do not start the next group meanwhile.
3. **Verify.** Read the batch report, then run the verification command of every task in the group yourself. Do not trust the report's statuses. Also run the slow checks the tasks name (backend integration tests, e2e specs). For a `[frontend]` group, check that the report has a "Visual check" table that covers every changed page at 1280, 768 and 390 px. If it is missing or incomplete without a stated reason, send the group back to the same implementer as a retry. Do not repeat the visual check yourself.
4. **Mark.** For each task whose verification passed, check the box at the `sourcePath` and `line` from the apply instructions (`- [ ]` → `- [x]`). Confirm the line still matches the task first. After the group, rerun `openspec instructions apply --change "<name>" --json` and confirm the progress changed.
5. **Retry.** If some tasks failed, send the failing commands with the last lines of their output back to the **same** implementer with SendMessage (load it with ToolSearch `select:SendMessage` if it is deferred). The implementer keeps the batch context, so this is cheaper than a new agent. Allow at most two retries per group, then pause and ask the human.
6. **Pause** and ask the human when the implementer reports a question or a blocker, when a task is unclear, when the work reveals a problem in `design.md` or the specs, when a task needs a change in another workspace, or when the work goes beyond the spec. Show the options as `openspec-apply-change` does in its "Implementation Paused" output.

Report progress after each group in one or two lines: the group, the tasks marked done, and what failed.

7. **Checkpoint.** If this group is the last group of its workspace, that is, the next group with unchecked tasks has a different tag, stop at a checkpoint (section 5) before you start the next group. After the last `[e2e]` group, run the final check (section 6) first. The hand-over in section 7 is the last checkpoint.

## 5. Checkpoints

The human reviews and commits the work of each workspace separately: contracts, backend, frontend, e2e. A workspace segment is a run of consecutive groups with the same tag. At the end of every segment:

1. Run `pnpm check`. If it fails in the workspace you just finished, treat it like a failed verification and use the retry rules of step 5. If it fails only in a later workspace and `design.md` expects that break (for example a renamed contract schema), do not fix it. List it in the checkpoint report.
2. Show a checkpoint report:
   - the workspace and the groups and tasks marked done in this segment;
   - the result of `pnpm check` and of the slow checks you ran;
   - the changed files of this segment (`git status --short`);
   - what the human must look at in review: deviations reported by the implementers, scenarios you think are covered weakly, and places where an implementer changed tests after they failed;
   - for a `[frontend]` segment, the "Visual check" tables with the screenshot paths.
3. Name the paths to stage: the workspace path and `openspec/changes/<name>/tasks.md`, plus any other file the segment changed. Ask the human to review, stage with `git add` and run `/git-commit`. Do not stage or commit yourself.
4. End your turn. Do not start the next group in the same turn.

If the human asks for changes at the checkpoint, hand them to the implementer of that workspace as a follow-up (SendMessage to the same agent if it is still available, otherwise a new one), verify the result as in step 3, and show the checkpoint report again.

When the human asks to continue, in this session or with a new `/takt-apply <name>`, run `git status --short`. If the workspace of the last checkpoint still has uncommitted changes, ask whether to continue without a commit. Then go on with the next group.

## 6. Final check

When all tasks are checked:

1. Run `pnpm check`.
2. Run `pnpm test:e2e`. It needs Docker and `pnpm infra:up`. If the infrastructure is not running, ask the human to start it instead of skipping the step.
3. If something fails, find the workspace it belongs to and hand the failure to the matching implementer as a follow-up batch, then rerun the failed check. If that workspace was already committed at an earlier checkpoint, list the fixed files separately in the hand-over, so the human can commit the fix on its own.

## 7. Hand over to the human

Finish with the "Implementation Complete" summary from `openspec-apply-change`, then add:

- the result of `pnpm check` and `pnpm test:e2e`;
- the list of changed files grouped by workspace (`git status --short`);
- the "Visual check" tables from the frontend batch reports with the screenshot paths, and a clear note for every page that was not checked visually;
- anything the human must look at in review: deviations reported by the implementers, scenarios that you think are covered weakly, and places where an implementer changed tests after they failed.

This is the checkpoint of the `[e2e]` segment, so also name the paths to stage as in section 5. Do not commit. The human reviews the last segment and commits it with `/git-commit`, then archives the change with `openspec-archive-change`.

## 8. Unattended mode

This mode is for the `nightly-ai-fabric` night run. You run as an Orca worker, nobody watches the terminal, and a coordinator session answers your questions. Everything above still applies except these points:

- **Pause → ask.** Wherever this skill says to pause and ask the human (step 6, after the retry limit of step 5, an unclear task, a problem in `design.md` or the specs, work beyond the spec), ask the coordinator with the Orca `ask` command from your preamble. Give the options from the "Implementation Paused" output, recommended option first. Apply the answer and continue. Never call `AskUserQuestion`.
- **Retry limit.** After two failed retries of one group, ask the coordinator once whether to try another approach. If the answer is to stop, or a third attempt also fails, restore the uncommitted files of that group (`git restore` and remove its new untracked files), then finish as failed (see below).
- **Checkpoint → commit and continue.** At a checkpoint (section 5) do steps 1 and 2 as written, then commit the segment yourself: read `.claude/skills/git-commit/SKILL.md` and follow its "Unattended mode" with the paths from step 3. Do not end your turn; go on with the next group.
- **Infrastructure.** If `pnpm test:e2e` reports that PostgreSQL is not reachable, do not start it. Finish as failed with that reason; the coordinator owns the infrastructure.
- **Changes in a committed workspace.** A fix from the final check (section 6) is committed as its own commit with `fix(<workspace>): ...`.
- **Finish.** Write the hand-over of section 7 to `.nightly/apply-<change>.md`, commit the last segment, and send `worker_done` with `--outcome succeeded` and that file as `--report-path`. Do not archive the change. If you could not finish, write what you have to the same file and send `--outcome failed` with the failing command and the last lines of its output in the summary.
