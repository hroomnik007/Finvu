#!/usr/bin/env bash
# Prints frontend=true|false and backend=true|false: does HEAD differ from the
# commit of the last run whose deploy job of that part succeeded?
#
# Comparing with the previous push is not enough: when a run fails or is replaced
# by a newer one, its changes would never deploy (2026-12-22: a frontend-only fix
# after a failed run skipped the backend and its migration).
#
# Needs a full checkout, gh with `actions: read`, and REPO=owner/name.
set -euo pipefail

runs=$(gh api "repos/$REPO/actions/workflows/deploy.yml/runs?branch=main&per_page=50" --jq '.workflow_runs[] | "\(.id) \(.head_sha)"')

frontend_sha='' backend_sha=''
while read -r id sha; do
  [ -n "$id" ] || continue
  ok=$(gh api "repos/$REPO/actions/runs/$id/jobs?per_page=100" --jq '.jobs[] | select(.conclusion == "success") | .name')
  if [ -z "$frontend_sha" ] && grep -qx deploy-frontend <<<"$ok"; then frontend_sha=$sha; fi
  if [ -z "$backend_sha" ] && grep -qx deploy-backend <<<"$ok"; then backend_sha=$sha; fi
  if [ -n "$frontend_sha" ] && [ -n "$backend_sha" ]; then break; fi
done <<<"$runs"

changed() { # <last deployed sha> <path>; unknown or rewritten history counts as changed
  if [ -n "$1" ] && git cat-file -e "$1^{commit}" 2>/dev/null && git diff --quiet "$1" HEAD -- "$2"; then echo false; else echo true; fi
}
echo "last deployed: frontend ${frontend_sha:-unknown}, backend ${backend_sha:-unknown}" >&2
echo "frontend=$(changed "$frontend_sha" finance-tracker)"
echo "backend=$(changed "$backend_sha" backend)"
