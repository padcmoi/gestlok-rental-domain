#!/usr/bin/env bash
# Proves the library the way the two applications consume it: builds it, installs it in each POC from the
# packed library (what an npm install from the registry gives), then runs the node script, the built Nuxt
# server and the NestJS API, and stops at the first expectation they do not meet.
set -euo pipefail

POC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIB_DIR="$(dirname "$POC_DIR")"
LOG_DIR="$(mktemp -d)"
SERVER_PIDS=()

cleanup() {
  for pid in "${SERVER_PIDS[@]}"; do
    kill "$pid" 2>/dev/null || true
  done
  rm -rf "${LOG_DIR:?}"
}
trap cleanup EXIT

step() {
  printf '\n== %s\n' "$*"
}

free_port() {
  node -e 'const server = require("node:net").createServer(); server.listen(0, "127.0.0.1", () => { console.log(server.address().port); server.close(); });'
}

# Another build of the library empties dist while it runs (tsup --clean), and leaves it without declarations when
# it fails: a POC installed from such a dist would typecheck against the JavaScript alone.
require_complete_dist() {
  local file
  for file in index.js index.cjs index.d.ts index.d.cts; do
    if [[ ! -s "$LIB_DIR/dist/$file" ]]; then
      echo "dist/$file is missing: another build of the library is running or has failed, run poc/run.sh again after it"
      exit 1
    fi
  done
}

# --install-links copies the packed library (its "files" only) instead of linking the working tree, and the
# library folder is removed first so a rebuilt dist is always the one installed.
install_poc() {
  require_complete_dist
  rm -rf "${1:?}/node_modules/@gestionpratique/gestlok-rental-domain"
  (cd "$1" && npm install --install-links --no-audit --no-fund --loglevel=error)
}

start_server() {
  local name="$1" dir="$2" port="$3"
  shift 3
  (cd "$dir" && exec env PORT="$port" HOST=127.0.0.1 "$@") >"$LOG_DIR/$name.log" 2>&1 &
  SERVER_PIDS+=("$!")
  if ! node "$POC_DIR/expect.mjs" wait "http://127.0.0.1:$port/" "$!"; then
    cat "$LOG_DIR/$name.log"
    exit 1
  fi
}

step "library: npm run build"
(cd "$LIB_DIR" && npm run build)

step "node: install, typecheck, run the script"
install_poc "$POC_DIR/node"
(cd "$POC_DIR/node" && npm run --silent typecheck && npm run --silent start && npm run --silent require-check)

step "nuxt4: install, typecheck, build"
install_poc "$POC_DIR/nuxt4"
(cd "$POC_DIR/nuxt4" && npm run --silent typecheck && npm run --silent build >"$LOG_DIR/nuxt4-build.log" 2>&1) || {
  cat "$LOG_DIR/nuxt4-build.log" 2>/dev/null || true
  exit 1
}

step "nuxt4: start the built server, call its Nitro route and its page"
NUXT_PORT="$(free_port)"
start_server nuxt4 "$POC_DIR/nuxt4" "$NUXT_PORT" node .output/server/index.mjs
node "$POC_DIR/expect.mjs" report "http://127.0.0.1:$NUXT_PORT/api/rental-domain"
node "$POC_DIR/expect.mjs" page "http://127.0.0.1:$NUXT_PORT/" "nuxt4 page"
node "$POC_DIR/expect.mjs" same-instance "http://127.0.0.1:$NUXT_PORT/api/rental-domain" "http://127.0.0.1:$NUXT_PORT/"

step "nestjs: install, build"
install_poc "$POC_DIR/nestjs"
(cd "$POC_DIR/nestjs" && npm run --silent build)

step "nestjs: start the API, call its controller"
NEST_PORT="$(free_port)"
start_server nestjs "$POC_DIR/nestjs" "$NEST_PORT" node dist/nestjs/src/main.js
node "$POC_DIR/expect.mjs" report "http://127.0.0.1:$NEST_PORT/rental-domain"

step "ALL POCS PASSED"
