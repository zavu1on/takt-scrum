#!/usr/bin/env bash
# Stop hook of the implementer subagents (runs as SubagentStop).
# Usage: verify-workspace.sh <contracts|backend|frontend|e2e>
#
# Runs the fast checks of one workspace. On failure it prints the output to stderr
# and exits with code 2, so the subagent cannot finish and must fix the problem.
# Slow checks (backend integration tests, e2e) are run by the orchestrator instead.
set -uo pipefail

workspace="${1:-}"
max_blocks="${TAKT_VERIFY_MAX_BLOCKS:-3}"
root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel)}"
cd "$root" || exit 1

case "$workspace" in
  contracts)
    checks=(
      "pnpm --filter @takt/contracts build"
      "pnpm --filter @takt/contracts typecheck"
      "pnpm --filter @takt/contracts test"
    )
    ;;
  backend)
    checks=(
      "pnpm --filter @takt/backend typecheck"
      "pnpm --filter @takt/backend test:unit"
    )
    ;;
  frontend)
    checks=(
      "pnpm --filter @takt/frontend typecheck"
      "pnpm --filter @takt/frontend test"
    )
    ;;
  e2e)
    checks=("pnpm --filter @takt/e2e typecheck")
    ;;
  *)
    echo "verify-workspace.sh: unknown workspace '$workspace'" >&2
    exit 1
    ;;
esac

# The hook input is JSON on stdin. The agent id keys the loop guard, so each subagent run
# gets its own counter.
input="$(cat)"
agent_key="$(
  printf '%s' "$input" | node -e '
    let raw = "";
    process.stdin.on("data", (chunk) => (raw += chunk));
    process.stdin.on("end", () => {
      try {
        const data = JSON.parse(raw);
        process.stdout.write(String(data.agent_id ?? data.session_id ?? "unknown"));
      } catch {
        process.stdout.write("unknown");
      }
    });
  '
)"
counter_dir="${TMPDIR:-/tmp}/takt-verify-workspace"
counter_file="$counter_dir/${agent_key//[^A-Za-z0-9_-]/_}-$workspace"
mkdir -p "$counter_dir"

for check in "${checks[@]}"; do
  if ! output="$($check 2>&1)"; then
    blocks="$(cat "$counter_file" 2>/dev/null || echo 0)"
    if ((blocks >= max_blocks)); then
      # Loop guard: let the subagent stop and report. The orchestrator reruns the checks anyway.
      rm -f "$counter_file"
      echo "verify-workspace.sh: '$check' still fails after $max_blocks attempts; letting the agent stop." >&2
      exit 0
    fi
    echo $((blocks + 1)) >"$counter_file"
    {
      echo "Workspace check failed: $check"
      echo "Fix the problem before finishing (attempt $((blocks + 1)) of $max_blocks). Last lines of the output:"
      echo
      printf '%s\n' "$output" | tail -n 120
    } >&2
    exit 2
  fi
done

rm -f "$counter_file"
exit 0
