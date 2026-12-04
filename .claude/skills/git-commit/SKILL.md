---
name: git-commit
description: Write a commit message in clear B2-level English from the staged diff and the chat context, show it, and create the commit. Run only when the user asks for it with /git-commit.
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

## 3. Commit

Show the message to the user, then commit it with a heredoc so the formatting stays exact:

```bash
git commit -F - <<'EOF'
<message>
EOF
```

- Never use `--no-verify`. If the lefthook pre-commit hook fails, show its output and stop. Do not fix the code and do not retry without the user.
- Do not amend, push or change the git config.
- After the commit, show `git log -1 --stat`.
