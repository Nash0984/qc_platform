# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
#
# The tools the checks and tests need beyond Node packages. CI no longer builds this image (GitHub Actions is off):
# .circleci/config.yml installs the same tools at the same versions in each job, so keep the two in step. The image still
# builds, so it can run the checks on any machine. It holds:
# - Chromium and its system libraries, from playwright-core at the version in package.json (build argument).
# - The fonts the letters name in server/domain/letters_pdf.ts: Noto Sans and Noto Naskh Arabic (fonts-noto-core),
#   Noto Sans CJK (fonts-noto-cjk). An agency server that prints letters needs the same fonts.
# - The lint tools npm run verify needs: ruff, ShellCheck, shfmt and reuse (versions read 2026-10-25 from PyPI);
#   reuse needs the `file` package to detect file encodings.
# - libatomic1: the Node 26 binary that actions/setup-node installs needs it (node:24-bookworm-slim leaves it out).
# Base: node:24-bookworm-slim, pinned by digest; the jobs still pick their Node version with actions/setup-node.
# Data handled: none. Access: built and pulled by CI with the job's own GitHub token; no secrets are baked in.
FROM node:24-bookworm-slim@sha256:55fb5f5a527ea2c5c4a95f963e48ef90aa38c7b346054fdc8ee9957a2b55d205

ARG PLAYWRIGHT_VERSION
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    PIPX_HOME=/opt/pipx \
    PIPX_BIN_DIR=/usr/local/bin

RUN test -n "$PLAYWRIGHT_VERSION" \
 && apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates file git libatomic1 pipx fonts-noto-core fonts-noto-cjk \
 && npx -y "playwright-core@${PLAYWRIGHT_VERSION}" install --with-deps chromium \
 && pipx install ruff==0.17.2 \
 && pipx install shellcheck-py==0.11.0.1 \
 && pipx install shfmt-py==4.2.0 \
 && pipx install reuse==6.2.0 \
 && rm -rf /var/lib/apt/lists/* /root/.npm /root/.cache
