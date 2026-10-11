#!/usr/bin/env bash
# One gate for the whole project: typecheck both packages, build the web app, run every test.
# Run it in the foreground. Each step has a time limit; the first failure stops the run and names the step.
set -u
cd "$(dirname "$0")/.."
OUT="$(mktemp -d)"; trap 'rm -rf "$OUT"' EXIT
step() { # name, seconds, command...
  local name="$1" secs="$2"; shift 2
  local t0=$SECONDS
  if timeout "$secs" "$@" >"$OUT/$name.log" 2>&1; then echo "ok    $name ($((SECONDS - t0))s)"
  else echo "FAIL  $name (exit $?, $((SECONDS - t0))s) -- last lines:"; tail -n 25 "$OUT/$name.log"; exit 1; fi
}
step "typecheck-server" 120 npx tsc --noEmit
step "typecheck-web" 180 npx --prefix web tsc -p web/tsconfig.app.json --noEmit
# The web build goes to a temporary folder so public/ (tracked) is not rewritten by a check.
# Tailwind and PostCSS resolve paths from the web folder, so the build runs from there.
step "build-web" 240 bash -c "cd web && node_modules/.bin/vite build --outDir '$OUT/web-dist' --emptyOutDir"
step "tests" 480 npm test --silent
# Report the counts rather than trusting the exit code alone.
grep -E "^# (tests|pass|fail|cancelled|skipped|todo)" "$OUT/tests.log" | tr '\n' ' '; echo
grep -q "^# fail 0" "$OUT/tests.log" || { echo "FAIL  tests reported failures"; exit 1; }
echo "verify: all steps passed"
