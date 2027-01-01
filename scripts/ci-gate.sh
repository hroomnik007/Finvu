#!/bin/bash
# The only thing the GitHub Actions SSH key may run on the server (forced command, 2027-01-01).
# Installed by hand as /usr/local/bin/ci-gate-finvu (root:root 755); CI does not update it.
# ~deploy/.ssh/authorized_keys: restrict,command="/usr/local/bin/ci-gate-finvu" ssh-ed25519 ...
# The client's command is compared with fixed words and never executed. The build arrives on
# stdin with its GitHub attestation (Sigstore) and is installed only when deploy.yml of this
# repository signed it on main, for a commit that is on origin/main and not older than the one
# already installed. So a leaked key alone cannot deploy anything else.
# Needs the GitHub CLI (`gh attestation verify`); no GitHub login.
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin

REPO=/var/www/finance-tracker-repo
LIVE=/var/www/finance-tracker/finance-tracker/dist
GITHUB_REPO=hroomnik007/Finvu
STATE="$HOME/.local/state/ci-gate-finvu"
MAX_BYTES=1073741824

fail() { echo "ci-gate: $*" >&2; exit 1; }

# Reads the build from stdin, verifies it, moves the checkout to its commit. Sets TMP and SHA.
receive() { # <part>
  TMP=$(mktemp -d /var/tmp/ci-gate-finvu.XXXXXX)
  trap 'rm -rf "$TMP"' EXIT
  head -c "$MAX_BYTES" > "$TMP/in.tar"
  # To stdout: nothing in the archive can choose where it is written.
  tar -xOf "$TMP/in.tar" payload > "$TMP/payload"
  tar -xOf "$TMP/in.tar" bundle.json > "$TMP/bundle.json"
  rm "$TMP/in.tar"
  SHA=$(gh attestation verify "$TMP/payload" --bundle "$TMP/bundle.json" --repo "$GITHUB_REPO" \
    --signer-workflow "$GITHUB_REPO/.github/workflows/deploy.yml" --source-ref refs/heads/main \
    --deny-self-hosted-runners --format json \
    --jq '.[0].verificationResult.signature.certificate.sourceRepositoryDigest') || fail "attestation not valid"
  [[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || fail "no commit in the attestation"

  mkdir -p "$STATE"
  exec 9> "$STATE/lock"
  flock -w 900 9
  cd "$REPO"
  git fetch -q origin main
  git merge-base --is-ancestor "$SHA" origin/main || fail "$SHA is not on origin/main"
  # A replayed older build is refused. To go back, revert the commit (or delete this file).
  if [ -s "$STATE/$1" ]; then
    git merge-base --is-ancestor "$(cat "$STATE/$1")" "$SHA" || fail "$SHA is older than the installed build"
  fi
  git reset -q --hard "$SHA"
  echo "ci-gate: verified $1 build of $SHA"
}

install_frontend() {
  receive frontend
  local new="$TMP/dist"
  mkdir "$new"
  tar -xzf "$TMP/payload" -C "$new" --no-same-owner --no-same-permissions
  [ -z "$(find "$new" ! -type f ! -type d -print -quit)" ] || fail "unexpected file type in the build"
  [ -s "$new/index.html" ] && [ -d "$new/assets" ] || fail "the build has no index.html or assets"
  cp -r "$new"/. "$LIVE/"
  # cp never removes the previous builds' hashed files, so they piled up (5,500 files / 425 MB by 2026-12).
  # Drop the ones this build no longer has once they are 14 days old: an open tab or a cached index.html
  # from a recent deploy can still load its chunks.
  find "$LIVE/assets" -type f -mtime +14 -printf '%f\n' \
    | while read -r f; do [ -e "$new/assets/$f" ] || rm -f -- "$LIVE/assets/$f"; done
  sudo systemctl reload nginx
  echo "$SHA" > "$STATE/frontend"
}

install_backend() {
  receive backend
  zstd -dcq "$TMP/payload" | docker load
  cd "$REPO"
  # Migrations run from the new image, as the role in backend/.env, before the switch;
  # the old container keeps serving until then.
  docker compose run --rm --no-deps -T backend node dist/scripts/migrate.js < /dev/null
  # Replace only the backend container and wait until its healthcheck passes.
  docker compose up -d --no-deps --no-build --wait --wait-timeout 90 backend || {
    docker compose logs backend --tail=50
    exit 1
  }
  echo "$SHA" > "$STATE/backend"
}

case "${SSH_ORIGINAL_COMMAND:-}" in
  install-frontend) install_frontend ;;
  install-backend) install_backend ;;
  *)
    cmd=${SSH_ORIGINAL_COMMAND:-}
    logger -p auth.warning -t ci-gate-finvu "rejected from ${SSH_CLIENT%% *}: $(printf %q "${cmd:0:80}")"
    echo "ci-gate: command not allowed" >&2
    exit 126
    ;;
esac
