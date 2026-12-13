#!/usr/bin/env bash
# Guard for unattended night runs (PreToolUse and PermissionRequest hook).
#
# It does nothing unless the file .nightly/unattended exists in the project directory.
# The nightly-ai-fabric coordinator creates that file only in the night worktree, so
# daytime sessions are not affected.
#
# Why a hook: auto mode, denyInsteadOfPrompting and askUserQuestionTimeout cannot be set
# from project or local settings, and Orca cannot pass --settings to a worker. Without a
# human, any open question dialog or permission prompt would block the worker all night.
set -uo pipefail

root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
[[ -f "$root/.nightly/unattended" ]] || exit 0

input="$(cat)"
event="$(printf '%s' "$input" | jq -r '.hook_event_name // empty')"
tool="$(printf '%s' "$input" | jq -r '.tool_name // empty')"

deny_permission() {
  jq -n --arg msg "$1" \
    '{hookSpecificOutput: {hookEventName: "PermissionRequest", decision: {behavior: "deny", message: $msg}}}'
  exit 0
}

block_tool() {
  echo "$1" >&2
  exit 2
}

if [[ "$event" == "PermissionRequest" ]]; then
  deny_permission "Unattended night run: nobody can approve this. Find another way that needs no approval, or ask the coordinator with the Orca ask command from your preamble."
fi

[[ "$event" == "PreToolUse" ]] || exit 0

case "$tool" in
  AskUserQuestion | EnterPlanMode)
    block_tool "Unattended night run: no human will answer. Ask the coordinator with the Orca ask command from your preamble, with options and your recommended option first."
    ;;
  Bash)
    command="$(printf '%s' "$input" | jq -r '.tool_input.command // empty')"
    forbidden=(
      'git[[:space:]].*push.*(--force|[[:space:]]-f([[:space:]]|$)|[[:space:]]\+)'
      'git[[:space:]].*push.*[[:space:]:](main|master)([[:space:]]|$)'
      'gh[[:space:]]+pr[[:space:]]+merge'
      'git[[:space:]].*reset[[:space:]]+--hard'
      'git[[:space:]].*(checkout|switch)[[:space:]]+(main|master)([[:space:]]|$)'
      'git[[:space:]].*branch[[:space:]]+-D'
      'rm[[:space:]]+-[a-zA-Z]*r[a-zA-Z]*[[:space:]]+(/|~|\$HOME|\.\.)'
    )
    for pattern in "${forbidden[@]}"; do
      if [[ "$command" =~ $pattern ]]; then
        block_tool "Unattended night run: this command is forbidden ($pattern). Do not work around it. If you cannot continue without it, report the blocker to the coordinator."
      fi
    done
    ;;
esac

exit 0
