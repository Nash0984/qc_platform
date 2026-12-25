# Image for Railway (docs/railway.md) and Cloud Run (docs/cloud-run.md).
# Railway builds it because railway.json sets the builder to DOCKERFILE; the build steps below stand in for a build command.
# 26.13.1 is the version in .nvmrc and satisfies "engines" in package.json (>=26.13.0).
ARG NODE_VERSION=26.13.1
FROM python:3.13-slim-bookworm AS ml-runtime
COPY requirements-ml-runtime.txt /tmp/requirements-ml-runtime.txt
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && python -m venv /opt/ml-venv \
  && /opt/ml-venv/bin/pip install --no-cache-dir --require-hashes -r /tmp/requirements-ml-runtime.txt \
  && /opt/ml-venv/bin/python -c "import numpy, scipy, sklearn, xgboost"

FROM node:${NODE_VERSION}-bookworm-slim

# poppler-utils (pdftoppm) and tesseract (English and Spanish) read scanned mail in server/domain/mailroom/neural_reader.ts.
# The Noto fonts are for letter PDFs: fonts-noto-core covers Latin and Arabic text, fonts-noto-cjk covers Chinese, Japanese and Korean.
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates \
    fonts-noto-cjk \
    fonts-noto-core \
    libgomp1 \
    poppler-utils \
    tesseract-ocr \
    tesseract-ocr-eng \
    tesseract-ocr-spa \
  && rm -rf /var/lib/apt/lists/*

# Copy the Python runtime and hash-locked model environment built on the same Debian release.
COPY --from=ml-runtime /usr/local /usr/local
COPY --from=ml-runtime /opt/ml-venv /opt/ml-venv

# Keep the production model engines discoverable by the server's `python3` subprocess.
ENV TESSDATA_PREFIX=/usr/share/tesseract-ocr/5/tessdata
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
  VIRTUAL_ENV=/opt/ml-venv \
  PATH="/opt/ml-venv/bin:${PATH}"
RUN python3 -c "import numpy, scipy, sklearn, xgboost"

# package.json "devEngines" requires npm (and optionally a version), and portal/package.json "packageManager" names pnpm.
# Install pnpm from portal/package.json, and only reinstall npm when a specific version is pinned. Global installs need root.
# /app belongs to the node user from the start, so no later chown has to copy the installed packages into a second layer.
WORKDIR /app
RUN chown node:node /app
COPY --chown=node:node .npmrc package.json package-lock.json tsconfig.json ./
COPY --chown=node:node portal/package.json portal/pnpm-lock.yaml ./portal/
RUN npm_version="$(node -p 'require("./package.json").devEngines?.packageManager?.version ?? ""')" \
  && if [ -n "$npm_version" ]; then npm install -g "npm@${npm_version}"; fi \
  && npm install -g "pnpm@$(node -p 'require("./portal/package.json").packageManager.split("@")[1]')"

# Install the packages first so a change to source alone reuses this layer.
# --ignore-scripts stops dependency install scripts from running. Only esbuild has one (it checks its binary), and it works without it.
USER node
RUN npm ci --ignore-scripts \
  && pnpm --dir portal install --frozen-lockfile --ignore-scripts

# Chromium at the build the locked playwright-core expects, plus the system libraries it links against. --with-deps runs apt, so it needs root.
USER root
RUN npx --no-install playwright-core install --with-deps chromium \
  && rm -rf /var/lib/apt/lists/*
USER node

# Copy only the folders the build and the server read, named one by one, so no other file in the working folder reaches the image.
# server and shared: the code. scripts: db_migrate.ts runs at deploy. portal: the web app. settings, reference_data, research, ml_pipeline,
# contracts: read at run time (server/rules, server/domain/mailroom and the policy and rules stores). openapi.json: served at /api/openapi.json.
# .dockerignore also keeps .git, node_modules, .env files, local data and key files out of the build context.
COPY --chown=node:node server ./server
COPY --chown=node:node shared ./shared
COPY --chown=node:node contracts ./contracts
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node settings ./settings
COPY --chown=node:node reference_data ./reference_data
COPY --chown=node:node research ./research
COPY --chown=node:node ml_pipeline ./ml_pipeline
COPY --chown=node:node openapi.json ./openapi.json
COPY --chown=node:node portal ./portal
# Writes the web app into public/ (server/routes/web.ts serves it).
RUN npm run build
# Builds the reports made from the rule source files once. Building them on request keeps a small server busy for a minute, and its health check goes unanswered.
ENV QCP_SOURCE_REPORTS=/app/source-reports
RUN npm run build:source-reports -- "$QCP_SOURCE_REPORTS"

# The server runs through tsx, which is a development dependency, so the install above keeps those.
# Railway sets PORT. The server listens on 127.0.0.1 unless HOST is set, and Railway reaches the container from outside it.
# npm start caps Node's heap at 45 percent of the container's memory. MALLOC_ARENA_MAX=2 keeps the C library from holding freed file buffers in one pool per thread.
# With both, the Rules screens stay under 512 MB (measured 2026-12-25: 412 MB at most with the Coverage and gaps tab open).
ENV NODE_ENV=production \
  MALLOC_ARENA_MAX=2 \
  HOST=0.0.0.0
EXPOSE 3000
CMD ["npm", "start"]
