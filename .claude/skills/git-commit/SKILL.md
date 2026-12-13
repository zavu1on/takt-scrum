---
name: git-commit
description: Write a commit message in clear B2-level English from the staged diff and the chat context, get the user's approval (yes / no / edit), and create the commit. Run only when the user asks for it with /git-commit.
disable-model-invocation: true
argument-hint: '[optional hint about the change]'
allowed-tools: Bash(git status *), Bash(git diff *), Bash(git log *), Bash(git commit *)
---

# git-commit

Create one commit from the staged changes. The message explains what changed and why, based on the diff and on what was discussed in this chat.

## 1. Collect the facts

Run:

```bash
git status --short
git diff --cached --stat
git diff --cached
git log -10 --format='%s'
```

If nothing is staged, show the unstaged and untracked files and ask the user what to stage. Do not stage files on your own initiative. If the user names the files, stage exactly those with `git add <paths>` and continue.

If the staged diff contains files that look like secrets (`.env.*` other than `.env.example`, keys, tokens), stop and warn the user.

If the arguments contain a hint, treat it as the most important input about intent.

## 2. Write the message

Follow Conventional Commits, as the existing history does:

```
<type>(<scope>): <subject>

<body>
```

- **type**: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `build`, `perf` or `style`. Pick the one that describes the main effect of the change.
- **scope** (optional): the workspace (`contracts`, `backend`, `frontend`, `e2e`) or the area (`openspec`, `ai`, `deps`). Leave it out when the change spans several workspaces.
- **subject**: imperative mood ("add", not "added"), lower case after the colon, no full stop at the end, at most 72 characters.
- **body**: wrap lines at 72 characters. Explain why the change was made and what it does at a level a reviewer needs. Use short bullet points for several separate changes. Skip the body only for a trivial change.
- If the change implements an OpenSpec change, add a line `Refs: openspec/changes/<change-name>` at the end of the body.
- If the session instructions require trailers (for example `Co-Authored-By`), add them after a blank line at the very end.

### Language

Write in English at the B2 level:

- short sentences with one idea each;
- common words instead of rare ones ("use", not "leverage"; "fix", not "rectify");
- technical terms and code identifiers as they are, in backticks only when it helps reading;
- no marketing words ("robust", "seamless", "powerful") and no filler ("this commit", "various changes").

### Sources

- Take the reasons from the chat: what problem the user wanted to solve and what decisions were made.
- Take the facts from the diff. Describe only what the staged diff contains, not what was discussed but left out.
- If the chat does not explain why, describe what changed and do not invent a reason.

## 3. Get approval

Never commit without the user's explicit approval of the exact message.

Show the full message in a fenced code block, then ask:

> Commit with this message? Reply `yes`, `no` or `edit <changes>`.

End your turn and wait for the reply. Do not run `git commit` in the same turn as the question.

Handle the reply:

- **`yes`**: go to step 4 with the message exactly as shown.
- **`no`**: do not commit. Leave the staged changes as they are and stop.
- **`edit <changes>`**: apply the requested changes to the message. The user may describe the change ("shorter subject", "mention the migration") or give new text; new text is used as written. Keep the rules from step 2 for everything the user did not change. Show the full new message and ask the same question again. Repeat until the reply is `yes` or `no`.
- **Anything else** (a question, an unclear answer): answer it if needed, then ask the same question again. Do not treat it as approval.

Approval applies only to the last message shown. After any edit, ask again.

If the staged changes differ from the ones the message describes (for example, the user staged more files during the discussion), rewrite the message and ask again.

## 4. Commit

Commit the approved message with a heredoc so the formatting stays exact:

```bash
git commit -F - <<'EOF'
<message>
EOF
```

- Never use `--no-verify`. If the lefthook pre-commit hook fails, show its output and stop. Do not fix the code and do not retry without the user.
- Do not amend, push or change the git config.
- After the commit, show `git log -1 --stat`.

## Unattended mode

Another skill or a worker contract of the `nightly-ai-fabric` night run may tell you to commit by following this file in unattended mode. Nobody approves the message then, so these rules replace the parts that need the user:

- Stage exactly the paths the caller names with `git add <paths>`. Never stage anything else, and never `git add -A` or `git add .`.
- Step 1 and step 2 apply as written. The intent comes from the caller (for example the OpenSpec change and the task group) instead of the chat.
- Skip step 3. Commit the message right away with step 4.
- If the staged diff contains files that look like secrets, unstage them, do not commit, and report the problem to the caller.
- If the lefthook pre-commit hook fails, run `pnpm format` for formatting errors only, stage the same paths again and retry once. For any other failure, or a second failure, do not commit and report the hook output to the caller. Never use `--no-verify`.
