# Worker specs

Every worker is started with:

```bash
ORCA orchestration worker-start --spec "<spec>" --task-title "<role>: <change>" \
  --worktree path:<worktree> --agent claude --model <model> --effort <effort> --json
```

The spec is the role template below with the placeholders filled in, followed by the full text of `unattended-contract.md`. Each template follows the Orca task-spec contract: target, change, constraints, ownership and observable acceptance. Keep specs self-contained: a worker knows nothing about the night except what its spec says.

| Role     | Model    | Effort   | Started in         |
| -------- | -------- | -------- | ------------------ |
| Probe    | `sonnet` | `low`    | section 4          |
| Planner  | `opus`   | `high`   | section 5          |
| Proposer | `opus`   | `high`   | section 6.1        |
| Applier  | `opus`   | `medium` | section 6.2        |
| Reviewer | `opus`   | `high`   | section 6.3        |
| Fixer    | `opus`   | `medium` | section 6.3        |
| Reporter | `sonnet` | `medium` | section 9          |

## Probe

```text
Probe for an unattended night run. Do not change any file.
1. Run `echo "$CLAUDE_CONFIG_DIR"` and `git rev-parse --abbrev-ref HEAD`.
2. Say which permission mode your session instructions report (for example "auto mode is active").
3. Call AskUserQuestion once with any question. The guard hook should block it; report the exact message you got.
Acceptance: worker_done --outcome succeeded whose summary lists the config dir, the branch, the permission mode and the hook result.
```

## Planner

```text
Target: milestone <milestone-id> "<title>" of takt-prd.md, branch feature/<slug>.
Change: write the plan of the milestone as a list of OpenSpec changes.
1. Read section 18 of takt-prd.md for the milestone row, then only the PRD sections for its requirement ids (section 10), user stories (section 13) and screens (section 14) that the row names.
2. Find what is already built: `openspec list --specs --json`, the archived changes in openspec/changes/archive/, `git log --oneline main..HEAD` and `git log --oneline -30 main`. A requirement is done only when a spec in openspec/specs/ covers it.
3. Split the remaining requirements into changes. Each change is a vertical slice a user can see, has size S (about one evening of human work) or M (two or three), and names the PRD requirement ids it covers. Order them by dependency. A change must not depend on a later one.
4. Write docs/nightly/<milestone-id>.md from .claude/skills/nightly-ai-fabric/templates/milestone-plan.md. Update the milestone row in docs/nightly/README.md: status `in-progress` (or `done`, see below) and the branch.
5. Commit both files: `docs(nightly): plan <milestone-id>`.
If every requirement of the milestone is already covered, write the plan with no changes, status `done`, and say so in the summary.
Constraints: do not create OpenSpec changes, do not edit code.
Ownership: docs/nightly/ only.
Acceptance: the plan file exists and is committed; every requirement id of the milestone row appears in exactly one change or in the "Already done" list with the spec that covers it.
```

## Proposer

```text
Target: OpenSpec change `<change>` of milestone <milestone-id>, worktree branch feature/<slug>.
Change: create the change artifacts (proposal.md, specs/, design.md, tasks.md).
Input for the proposal: <description from the plan>. PRD requirement ids: <ids>. Read those requirement rows, the related user stories and screens in takt-prd.md, and the decisions already logged in docs/nightly/<milestone-id>.md.
<If the operator note has product guidance for this change:> Operator guidance for this change: <guidance>. Follow it; it wins over the PRD where they differ.
Steps:
1. Invoke the openspec-propose skill with the change name and the input above.
2. Before you write the artifacts, collect every material open question and ask the coordinator about each one (see the contract). Write the artifacts only after all answers arrived.
3. In design.md add a section "Decisions from the night run" that lists every question, the answer and who decided it (coordinator or your own assumption).
4. Run `openspec validate <change> --strict`. Fix every error.
5. Commit openspec/changes/<change>/ only: `docs(openspec): propose <change>`.
Constraints: follow openspec/config.yaml rules strictly, especially the task format that takt-apply checks (one workspace tag per task, a verification command per task, at most five tasks per group, groups ordered contracts -> backend -> frontend -> e2e). Every user-visible behaviour needs an e2e task unless design.md says why not.
Ownership: openspec/changes/<change>/ only.
Acceptance: validation passes, the commit exists, and the summary lists the number of requirements, scenarios, task groups and questions asked.
```

## Applier

```text
Target: OpenSpec change `<change>` in the worktree, branch feature/<slug>.
Change: implement every task of openspec/changes/<change>/tasks.md.
Invoke the takt-apply skill with the arguments `<change> --unattended` and follow its unattended mode. It delegates task groups to the implementer subagents, verifies them, commits each workspace segment and runs the final check.
<If this is a retry:> The previous attempt failed. The coordinator saw this failure: <command and last lines of output>. Start from the takt-apply recovery step.
Constraints: do not edit proposal.md, specs/ or design.md. If the work shows that they are wrong, ask the coordinator.
Ownership: the workspaces the tasks name and openspec/changes/<change>/tasks.md.
Acceptance: every task is checked, `pnpm check` and `pnpm test:e2e` pass, the working tree is clean, and the summary contains the takt-apply hand-over (visual check tables, deviations, weakly covered scenarios, tests changed after failing). Write the hand-over to .nightly/apply-<change>.md and pass it as --report-path.
```

## Reviewer

```text
Target: the commits of OpenSpec change `<change>`: <start-commit>..HEAD in the worktree.
Change: review the change. Do not edit any file except your report.
1. Invoke the code-review skill at level high on the range <start-commit>..HEAD.
2. Check spec coverage: for every scenario in openspec/changes/<change>/specs/**/spec.md find the test that covers it (the seam named in design.md). List scenarios without a test or with a test that does not assert the scenario's THEN.
3. Check that tests were not weakened: look for skipped tests, removed assertions, `.only`, `waitForTimeout`, and tests changed in the same commit as the code they test in a way that loosens them.
4. Check the workspace CLAUDE.md rules for the changed files.
Write .nightly/review-<change>.md with one table: severity (important / nit), file:line, finding, suggested fix. `important` means a bug, a missing scenario, a weakened test or a broken rule; everything else is a nit.
Constraints: read-only except the report.
Acceptance: the report exists and the summary gives the number of important findings and nits.
```

## Fixer

```text
Target: OpenSpec change `<change>`, review findings in .nightly/review-<change>.md.
Change: fix every finding of severity important. Ignore nits.
Work test-first: for a bug or a missing scenario, write the failing test first at the seam design.md names, then fix the code. Delegate each workspace's fixes to its implementer subagent (contracts-implementer, backend-implementer, frontend-implementer, e2e-implementer) as takt-apply does, one at a time.
Run `pnpm check` and the e2e specs you touched. Commit each workspace separately: `fix(<workspace>): address review of <change>`.
Constraints: do not change specs/ or design.md. A finding you think is wrong is not fixed; explain why in the report.
Ownership: the workspaces the findings name.
Acceptance: write .nightly/fix-<change>.md with each important finding and its result (fixed with commit, or rejected with reason), pass it as --report-path.
```

## Reporter

See `report.md` for the full spec.
