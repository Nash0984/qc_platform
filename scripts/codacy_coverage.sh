#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Sends the lcov coverage reports named on the command line to Codacy, so Codacy's pull request gate can check the coverage of changed lines. It downloads the pinned Codacy coverage reporter release, checks its SHA-512, and runs its report command once with every file. On x86_64 it runs the native Linux build; on any other CPU it runs the Java build, because the release publishes no checksum for its ARM build. With CODACY_PROJECT_TOKEN unset or empty, or when github.com or Codacy cannot be reached or refuses the report, it prints a notice and exits 0, so an outside service cannot fail the merge gate; a checksum mismatch still fails. Usage: npm run ci:codacy-coverage -- coverage/part-1.lcov coverage/part-2.lcov coverage/part-3.lcov.
# @module scripts/codacy_coverage
# @see https://github.com/codacy/codacy-coverage-reporter
# @remarks
# Data handled: no personal data. It sends line coverage counts and file paths of the repository's code to Codacy. The Codacy project token is read from the environment only; it is never printed or written to a file.
# Access: run by the coverage job of .github/workflows/verify.yml and .circleci/config.yml after the three test parts; needs CODACY_PROJECT_TOKEN (a repository secret on GitHub, a project environment variable on CircleCI), network access to github.com and app.codacy.com, and Java on a non-x86_64 machine.
set -euo pipefail

# Codacy coverage reporter release and the SHA-512 Codacy publishes for its x86_64 Linux build
# (codacy-coverage-reporter-linux.SHA512SUM) and for its Java build (codacy-coverage-reporter-assembly.jar.SHA512SUM),
# release 14.1.3, read 2026-11-08. To update, change all three together from that release's files.
version=14.1.3
linux_sha512=73a6c93fc5db509fd0423d6e545759c3f61d8360ee12054e32a9277daab6add0da6c6639248f6ed6c0042366440293ebc0b6144325aef52c5d3d4b230d65eb17
jar_sha512=551d495c3eb306c6948511e074d6fa60f35191beb33296b016214ae3803450a5f49149ac305a6c88a89f4db89ed97938566db156b940a900774b7a1e191c2d5d

if [ "$#" -eq 0 ]; then
  echo "usage: codacy_coverage.sh <lcov file>..." >&2
  exit 2
fi
if [ -z "${CODACY_PROJECT_TOKEN:-}" ]; then
  echo "CODACY_PROJECT_TOKEN is not set, so no coverage was sent to Codacy." >&2
  exit 0
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# Codacy and github.com are outside services: when either is unreachable, coverage is not sent and the job still passes,
# because diff-cover in the next step is the merge gate's coverage check. A checksum mismatch still fails the job.
skip() {
  echo "Coverage not sent to Codacy: $1. The changed-line check still runs." >&2
  exit 0
}
fetch() {
  curl -fsSL --retry 2 -o "$1" "$2" || skip "could not download the reporter from $2"
}
base="https://github.com/codacy/codacy-coverage-reporter/releases/download/${version}"
if [ "$(uname -m)" = x86_64 ]; then
  bin="$work/codacy-coverage-reporter"
  fetch "$bin" "$base/codacy-coverage-reporter-linux"
  echo "${linux_sha512}  $bin" | sha512sum -c -
  chmod +x "$bin"
  reporter=("$bin")
else
  if ! command -v java >/dev/null; then
    echo "Java is not installed. Install a Java runtime (scripts/ci_runner_setup.sh does this on the ARM64 runner), then run this again." >&2
    exit 1
  fi
  jar="$work/codacy-coverage-reporter.jar"
  fetch "$jar" "$base/codacy-coverage-reporter-assembly.jar"
  echo "${jar_sha512}  $jar" | sha512sum -c -
  reporter=(java -jar "$jar")
fi

args=()
for report in "$@"; do
  args+=(-r "$report")
done
if ! "${reporter[@]}" report "${args[@]}"; then
  skip "Codacy did not take the coverage report (service down or token refused)"
fi
