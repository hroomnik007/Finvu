#!/bin/bash
# The only thing the GitHub Actions SSH key may run on the server (forced command, 2027-01-01).
# Installed by hand as /usr/local/bin/ci-gate-finvu (root:root 755); CI does not update it.
# ~deploy/.ssh/authorized_keys: restrict,command="/usr/local/bin/ci-gate-finvu" ssh-ed25519 ...
# The client's command is compared with fixed words and never executed, so a leaked key
# can only deploy what is already on origin/main.
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin

REPO=/var/www/finance-tracker-repo
LIVE=/var/www/finance-tracker/finance-tracker/dist

update_repo() {
  exec 9> "$HOME/.ci-gate-finvu.lock"
  flock -w 900 9
  cd "$REPO"
  git fetch origin main
  git reset --hard origin/main
}

deploy_frontend() {
  update_repo
  cd "$REPO/finance-tracker"
  rm -rf ~/.npm/_cacache || true
  rm -rf node_modules && npm cache clean --force
  npm ci --legacy-peer-deps --ignore-scripts
  export PATH="$PATH:$PWD/node_modules/.bin"
  git log --pretty=format:'{"hash":"%h","date":"%ad","message":"%s"}' --date=short -50 2>/dev/null | grep -v '^$' | awk 'NR==1{print "["} NR>1{print ","} {print} END{print "]"}' > public/changelog.json || echo "[]" > public/changelog.json
  VITE_API_URL=https://api.pedani.eu VITE_BASE_URL=/ VITE_BUILD_DATE=$(date +'%Y.%m.%d') npm run build
  sudo mkdir -p "$LIVE"
  sudo chown -R deploy:deploy "$LIVE"
  cp -r dist/* "$LIVE/"
  # cp never removes the previous builds' hashed files, so they piled up (5,500 files / 425 MB by 2026-12).
  # Drop the ones this build no longer has once they are 14 days old: an open tab or a cached index.html
  # from a recent deploy can still load its chunks.
  find "$LIVE/assets" -type f -mtime +14 -printf '%f\n' \
    | while read -r f; do [ -e "dist/assets/$f" ] || rm -f -- "$LIVE/assets/$f"; done
  sudo systemctl reload nginx
}

deploy_backend() {
  update_repo
  cd "$REPO/backend"
  rm -rf ~/.npm/_cacache || true
  rm -rf node_modules && npm cache clean --force
  npm ci --prefer-offline --ignore-scripts
  # Same role as the running backend; only the host differs outside Docker.
  local url
  url=$(sed -n 's/^DATABASE_URL=//p' .env | sed 's/@postgres:5432/@127.0.0.1:5432/')
  [[ "$url" == *@127.0.0.1:5432/* ]] || { echo "ci-gate: unexpected DATABASE_URL in backend/.env" >&2; exit 1; }
  DATABASE_URL="$url" npm run db:migrate
  cd "$REPO"
  # Build first, then replace only the backend container and wait until its
  # healthcheck passes; the old container keeps serving during the build.
  docker compose build backend
  docker compose up -d --no-deps --remove-orphans --wait --wait-timeout 90 backend || {
    docker compose logs backend --tail=50
    exit 1
  }
}

case "${SSH_ORIGINAL_COMMAND:-}" in
  deploy-frontend) deploy_frontend ;;
  deploy-backend) deploy_backend ;;
  *)
    cmd=${SSH_ORIGINAL_COMMAND:-}
    logger -p auth.warning -t ci-gate-finvu "rejected from ${SSH_CLIENT%% *}: $(printf %q "${cmd:0:80}")"
    echo "ci-gate: command not allowed" >&2
    exit 126
    ;;
esac
