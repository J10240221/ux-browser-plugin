#!/bin/zsh

set -euo pipefail

if [[ $# -lt 1 || $# -gt 2 ]]; then
  echo "Usage: $0 <pr-number> [gemini|cursor|all]" >&2
  exit 1
fi

PR_NUMBER="$1"
TARGET="${2:-all}"

case "$TARGET" in
  gemini|cursor|all)
    ;;
  *)
    echo "Unsupported target: $TARGET" >&2
    exit 1
    ;;
esac

REMOTE_URL="$(git remote get-url origin)"
if [[ "$REMOTE_URL" =~ github\.com[:/]([^/]+)/([^/.]+)(\.git)?$ ]]; then
  REPO_OWNER="${match[1]}"
  REPO_NAME="${match[2]}"
else
  echo "Unable to parse GitHub owner/repo from origin: $REMOTE_URL" >&2
  exit 1
fi

CREDENTIALS="$(printf 'protocol=https\nhost=github.com\n\n' | git credential fill)"
GITHUB_USERNAME="$(printf '%s\n' "$CREDENTIALS" | sed -n 's/^username=//p')"
GITHUB_TOKEN="$(printf '%s\n' "$CREDENTIALS" | sed -n 's/^password=//p')"
AUTHORIZATION_HEADER="$(python3 -c 'import base64, sys; print("Authorization: Basic " + base64.b64encode(f"{sys.argv[1]}:{sys.argv[2]}".encode()).decode())' "$GITHUB_USERNAME" "$GITHUB_TOKEN")"

if [[ -z "$GITHUB_USERNAME" || -z "$GITHUB_TOKEN" || -z "$AUTHORIZATION_HEADER" ]]; then
  echo "Unable to load GitHub credentials from git credential helper." >&2
  exit 1
fi

post_comment() {
  local body="$1"
  local payload

  payload="$(python3 -c 'import json, sys; print(json.dumps({"body": sys.argv[1]}))' "$body")"

  curl --noproxy '*' \
    -sS \
    -X POST \
    -H 'Accept: application/vnd.github+json' \
    -H "$AUTHORIZATION_HEADER" \
    -H 'X-GitHub-Api-Version: 2022-11-28' \
    "https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/issues/${PR_NUMBER}/comments" \
    -d "$payload"
}

if [[ "$TARGET" == "gemini" || "$TARGET" == "all" ]]; then
  echo "Triggering Gemini review on PR #${PR_NUMBER}"
  post_comment '/gemini review' >/dev/null
fi

if [[ "$TARGET" == "cursor" || "$TARGET" == "all" ]]; then
  echo "Triggering Cursor Bugbot review on PR #${PR_NUMBER}"
  post_comment 'cursor review' >/dev/null
fi

echo "Review trigger comments posted."
