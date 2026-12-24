#!/usr/bin/env bash
# End-to-end test of the "Smoke public URLs" step of
# .github/workflows/deploy-hostinger.yml, focused on the 404 probes.
#
# The step is extracted from the workflow (not copied), so this runs the exact
# bytes CI runs against a local Bun server that plays the public origin. It
# proves that an unknown /es/ URL must come back as a real 404 whose page is
# the Spanish product page (lang="es"), and that every other outcome fails the
# step: a 200, a 404 in English, an empty 404 and a generic host 404 (issue #72
# only worked on Apache; nothing in the deploy used to check the live server).
#
# Set DEPLOY_WORKFLOW to point at another copy of the workflow to see the
# "fails" scenarios turn red without the probe.
#
# No network beyond 127.0.0.1. Plain bash (3.2 and 5) plus Bun. Run from the
# repo root: bash scripts/tests/deploy_smoke_probe_test.sh
# Exit 0 only when every scenario behaves as expected.
set -euo pipefail

cd "$(dirname "$0")/../.."
workflow="${DEPLOY_WORKFLOW:-.github/workflows/deploy-hostinger.yml}"

work="$(mktemp -d)"
server_pid=""
cleanup() {
  if [ -n "$server_pid" ]; then
    kill "$server_pid" 2>/dev/null || true
  fi
  rm -rf "$work"
}
trap cleanup EXIT

pass=0
fail=0
ok() {
  pass=$((pass + 1))
  printf 'ok - %s\n' "$1"
}
not_ok() {
  fail=$((fail + 1))
  printf 'NOT OK - %s\n' "$1"
  printf '%s\n' "$2" | sed 's/^/  /'
}

if ! command -v bun >/dev/null 2>&1; then
  printf 'NOT OK - bun is required to run the local origin\n'
  exit 1
fi

# --- 1. Extract the smoke step from the workflow -------------------------------
smoke="${work}/smoke.sh"
awk '
  /^      - name: Smoke public URLs$/ { in_step = 1; next }
  in_step && /^        run: \|$/ { in_run = 1; next }
  in_run && /^      - name:/ { exit }
  in_run { sub(/^          /, ""); print }
' "$workflow" >"$smoke"
if [ "$(wc -l <"$smoke" | tr -d ' ')" -lt 20 ] || ! grep -q 'omnimon-deploy-probe' "$smoke"; then
  printf 'NOT OK - could not extract the smoke step from %s\n' "$workflow"
  exit 1
fi
ok "smoke step extracted from $workflow ($(wc -l <"$smoke" | tr -d ' ') lines)"

# --- 2. A local origin whose /es/ probe answer is chosen per scenario -----------
cat >"${work}/origin.ts" <<'TS'
// argv[2] selects how an unknown /es/ URL is answered. Prints the port first.
const mode = process.argv[2];
const page = (lang: string) =>
  `<!doctype html><html lang="${lang}"><head><meta name="omnimon-build" content="x"></head>` +
  `<body><button id="theme-toggle">t</button></body></html>`;
const html = (body: string, status: number) =>
  new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(req) {
    const path = new URL(req.url).pathname;
    if (path.startsWith("/es/omnimon-deploy-probe")) {
      switch (mode) {
        case "ok": return html(page("es"), 404);
        case "wrong-lang": return html(page("en"), 404);
        case "status-200": return html(page("es"), 200);
        case "empty-404": return html("", 404);
        case "generic-404": return html("<!doctype html><title>404 Not Found</title>", 404);
        default: return html("unknown mode", 500);
      }
    }
    if (path.startsWith("/omnimon-deploy-probe")) return html(page("en"), 404);
    return html(page(path.startsWith("/es/") ? "es" : "en"), 200);
  },
});
console.log(server.port);
await new Promise(() => {});
TS

# run_scenario <mode>: prints the step output, returns the step's exit code.
run_scenario() {
  local mode="$1" port_file="${work}/port" tmp="${work}/tmp-${1}"
  rm -f "$port_file"
  bun "${work}/origin.ts" "$mode" >"$port_file" &
  server_pid=$!
  local waited=0
  while [ ! -s "$port_file" ] && [ "$waited" -lt 100 ]; do
    sleep 0.1
    waited=$((waited + 1))
  done
  [ -s "$port_file" ] || { printf 'origin did not start\n'; return 99; }
  mkdir -p "$tmp"
  : >"${tmp}/deploy-routes.txt"
  for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
    printf '/page-%s/\n' "$i" >>"${tmp}/deploy-routes.txt"
  done
  local code=0
  SITE_URL="http://127.0.0.1:$(head -n1 "$port_file")" \
    RUNNER_TEMP="$tmp" GITHUB_RUN_ID=1 GITHUB_RUN_ATTEMPT=1 \
    bash "$smoke" 2>&1 || code=$?
  kill "$server_pid" 2>/dev/null || true
  wait "$server_pid" 2>/dev/null || true
  server_pid=""
  return "$code"
}

expect_pass() {
  local out code=0
  out="$(run_scenario "$1")" || code=$?
  if [ "$code" -eq 0 ] && printf '%s' "$out" | grep -q '/es/omnimon-deploy-probe'; then
    ok "$2"
  else
    not_ok "$2 (exit $code)" "$out"
  fi
}

expect_fail() {
  local out code=0
  out="$(run_scenario "$1")" || code=$?
  if [ "$code" -ne 0 ] && [ "$code" -ne 99 ] && printf '%s' "$out" | grep -q "$3"; then
    ok "$2"
  else
    not_ok "$2 (exit $code, wanted a failure mentioning '$3')" "$out"
  fi
}

expect_pass ok "a Spanish 404 page for an unknown /es/ URL passes the smoke"
expect_fail status-200 "a 200 on an unknown /es/ URL fails the smoke" 'bajo /es/.*llego 200'
expect_fail wrong-lang "a 404 page in English under /es/ fails the smoke" 'lang="es"'
expect_fail empty-404 "an empty 404 under /es/ fails the smoke" 'lang="es"'
expect_fail generic-404 "a generic host 404 under /es/ fails the smoke" 'lang="es"'

printf 'deploy_smoke_probe: PASS=%d FAIL=%d\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
