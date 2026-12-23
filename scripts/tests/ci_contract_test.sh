#!/usr/bin/env bash
# Contract test: Landing CI typechecks and reports coverage (issue #74).
# `astro build` does not typecheck .astro/.ts sources, so without the check
# step a type error lands green until runtime. Fails closed: the check step
# disappearing, or being softened with continue-on-error, fails this test.
#
# Run from the repo root: bash scripts/tests/ci_contract_test.sh
# Exit 0 only when every test passes. Prints PASS/FAIL counts.
set -euo pipefail

cd "$(dirname "$0")/../.."
workflow=".github/workflows/ci.yml"

pass=0
fail=0

present() {
  local out code
  code=0
  out="$(grep -F -- "$2" "$workflow" 2>&1)" || code=$?
  if [ "$code" -eq 0 ]; then
    pass=$((pass + 1))
    printf 'ok - %s\n' "$1"
  elif [ "$code" -eq 1 ]; then
    fail=$((fail + 1))
    printf 'NOT OK - %s: [%s] missing from %s\n' "$1" "$2" "$workflow"
  else
    fail=$((fail + 1))
    printf 'NOT OK - %s: grep error: %s\n' "$1" "$out"
  fi
}

absent() {
  local out code
  code=0
  out="$(grep -F -- "$2" "$workflow" 2>&1)" || code=$?
  if [ "$code" -eq 1 ]; then
    pass=$((pass + 1))
    printf 'ok - %s\n' "$1"
  elif [ "$code" -eq 0 ]; then
    fail=$((fail + 1))
    printf 'NOT OK - %s: [%s] present in %s\n' "$1" "$2" "$workflow"
  else
    fail=$((fail + 1))
    printf 'NOT OK - %s: grep error: %s\n' "$1" "$out"
  fi
}

before() {
  local line_a line_b
  line_a="$(grep -n -F -- "$2" "$workflow" | head -n 1 | cut -d: -f1)"
  line_b="$(grep -n -F -- "$3" "$workflow" | head -n 1 | cut -d: -f1)"
  if [ -n "$line_a" ] && [ -n "$line_b" ] && [ "$line_a" -lt "$line_b" ]; then
    pass=$((pass + 1))
    printf 'ok - %s\n' "$1"
  else
    fail=$((fail + 1))
    printf 'NOT OK - %s: [%s] (line %s) is not before [%s] (line %s)\n' "$1" "$2" "$line_a" "$3" "$line_b"
  fi
}

present "typecheck step runs astro check" "bun run check"
absent "no step is softened with continue-on-error" "continue-on-error: true"
before "typecheck runs before build" "bun run check" "run: bun run build"
present "coverage step runs the defined coverage script" "bun run test:coverage"
before "test step runs before coverage" "- name: Test" "- name: Coverage"

printf '\n%d pass, %d fail\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
