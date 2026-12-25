#!/usr/bin/env bash
# Behavior test of the "does not move production backwards" step of
# .github/workflows/deploy-hostinger.yml.
#
# The step is extracted from the workflow (not copied) and runs in a scratch
# repository against a fake curl that plays the public origin. A run that lost
# the race against a newer main deploy must skip the upload; a divergent or
# unknown build must still fail.
#
# Set DEPLOY_WORKFLOW to test another copy. No network. Run from the repo root:
# bash scripts/tests/deploy_advance_guard_test.sh
set -euo pipefail

cd "$(dirname "$0")/../.."
workflow="$PWD/${DEPLOY_WORKFLOW:-.github/workflows/deploy-hostinger.yml}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fail=0

guard="${work}/guard.sh"
awk '
  /^      - name: Verify the promoted SHA does not move production backwards$/ { in_step = 1; next }
  in_step && /^        run: \|$/ { in_run = 1; next }
  in_run && /^      (- name:|#)/ { exit }
  in_run { sub(/^          /, ""); print }
' "$workflow" >"$guard"
grep -q 'merge-base --is-ancestor' "$guard" || { echo "NOT OK - guard step not found"; exit 1; }

repo="${work}/repo"
git init -q "$repo"
commit() {
  git -C "$repo" -c user.name=t -c user.email=t@example.test -c commit.gpgsign=false \
    commit -q --allow-empty -m "$1"
  git -C "$repo" rev-parse HEAD
}
first="$(commit first)"
second="$(commit second)"
third="$(commit third)"
git -C "$repo" update-ref refs/remotes/origin/main "$third"
git -C "$repo" checkout -q --detach "$first"
side="$(commit side)"
git -C "$repo" checkout -q --detach "$third"
unmerged="$(commit unmerged)"

mkdir "${work}/bin"
cat >"${work}/bin/curl" <<'SH'
#!/usr/bin/env bash
while [ "$#" -gt 0 ]; do
  [ "$1" = "-o" ] && { out="$2"; shift; }
  shift
done
printf '<meta name="omnimon-build" content="%s">' "$SERVED" >"$out"
printf '200'
SH
chmod +x "${work}/bin/curl"

# scenario <name> <release sha> <served> <expected exit> <expected superseded>
scenario() {
  local out="${work}/output" code=0 superseded=no
  : >"$out"
  (cd "$repo" && PATH="${work}/bin:$PATH" SERVED="$3" RELEASE_SHA="$2" SITE_URL=https://origin.test \
    BUILD_META_NAME=omnimon-build RUNNER_TEMP="$work" GITHUB_OUTPUT="$out" GITHUB_RUN_ID=1 \
    GITHUB_RUN_ATTEMPT=1 GITHUB_EVENT_NAME="${EVENT:-workflow_run}" bash "$guard") \
    >"${work}/log" 2>&1 || code=$?
  grep -qx 'superseded=true' "$out" && superseded=yes
  if [ "$code" = "$4" ] && [ "$superseded" = "$5" ]; then
    echo "ok - $1"
  else
    fail=1
    echo "NOT OK - $1 (exit ${code}, superseded ${superseded})"
    sed 's/^/  /' "${work}/log"
  fi
}

scenario "an older build is replaced" "$second" "$first" 0 no
scenario "the same build is published again" "$second" "$second" 0 no
scenario "a newer main build is left alone" "$second" "$third" 0 yes
scenario "a divergent build fails" "$second" "$side" 1 no
scenario "a newer build outside main fails" "$second" "$unmerged" 1 no
scenario "an unknown commit fails" "$second" 0123456789012345678901234567890123456789 1 no
scenario "a local build without a commit fails" "$second" dev 1 no
EVENT=workflow_dispatch scenario "a deliberate rollback is allowed" "$first" "$third" 0 no

# Every step after the guard, except the summary, must obey the skip.
unguarded="$(awk '
  /^      - name:/ { if (seen && step != "" && !ok) print step; step = $0; ok = 0 }
  /^        if: steps.advance.outputs.superseded != / { ok = 1 }
  /^        if: always\(\)$/ { ok = 1 }
  /^        id: advance$/ { seen = 1; ok = 1 }
  END { if (!seen) print "guard step without id"; else if (!ok) print step }
' "$workflow")"
if [ -z "$unguarded" ]; then
  echo "ok - no later step runs when the deploy is superseded"
else
  fail=1
  printf 'NOT OK - steps that ignore the skip:\n%s\n' "$unguarded"
fi
exit "$fail"
