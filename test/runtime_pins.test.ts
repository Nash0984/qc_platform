// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Keeps the Replit development shell, CI and production image on compatible runtimes.
 * @module runtime_pins.test
 * @remarks
 * Data handled: none (repository configuration only).
 * Access: none - reads local configuration files.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";

const read = (path: string) =>
  readFileSync(resolve(process.cwd(), path), "utf8");

const versionParts = (value: string, label: string) => {
  const match = /^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(value);
  assert.ok(match, `${label} must be a numeric version`);
  return [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
};

const compareVersions = (left: number[], right: number[]) => {
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
};

test("Replit development and production hosts use compatible runtime pins", () => {
  const nodeVersion = read(".nvmrc").trim();
  const nodeParts = versionParts(nodeVersion, ".nvmrc");
  const packageJson = JSON.parse(read("package.json")) as {
    engines: { node: string };
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const engineFloor = /^>=(\d+)\.(\d+)\.(\d+)$/.exec(packageJson.engines.node);
  assert.ok(engineFloor, "package.json must declare a numeric Node minimum");
  assert.ok(
    compareVersions(nodeParts, engineFloor.slice(1).map(Number)) >= 0,
    ".nvmrc must satisfy package.json's Node minimum",
  );

  const dockerNodeVersion = /^ARG NODE_VERSION=(\S+)$/m.exec(
    read("Dockerfile"),
  )?.[1];
  assert.equal(dockerNodeVersion, nodeVersion, "Dockerfile Node pin");
  assert.match(
    read(".github/workflows/verify.yml"),
    /^\s+node-version-file: \.nvmrc$/m,
    "CI must use the repository Node pin",
  );

  const pythonImage = /^FROM python:(\d+\.\d+)-\S+ AS ml-runtime$/m.exec(
    read("Dockerfile"),
  )?.[1];
  assert.ok(pythonImage, "Dockerfile must declare its Python runtime");

  if (existsSync(resolve(process.cwd(), ".replit"))) {
    const replit = read(".replit");
    const modules = /^modules\s*=\s*\[([^\]]+)\]/m.exec(replit)?.[1];
    assert.ok(modules, ".replit must declare its development runtimes");
    const moduleNames = [...modules.matchAll(/"([^"]+)"/g)].map(
      (match) => match[1],
    );
    assert.ok(
      moduleNames.includes(`nodejs-${nodeParts[0]}`),
      ".replit Node major must match .nvmrc",
    );
    const replitPython = moduleNames.find((name) =>
      /^python-base-\d+\.\d+$/.test(name),
    );
    assert.equal(
      replitPython?.replace("python-base-", ""),
      pythonImage,
      ".replit Python runtime must match the production image",
    );
  }

  const railway = JSON.parse(read("railway.json")) as {
    build: { builder: string; dockerfilePath: string };
    deploy: { startCommand: string };
  };
  assert.equal(railway.build.builder, "DOCKERFILE");
  assert.equal(railway.build.dockerfilePath, "Dockerfile");
  assert.equal(railway.deploy.startCommand, "npm start");

  for (const path of ["package.json", "portal/package.json"]) {
    const manifest = JSON.parse(read(path)) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const directDependencies = {
      ...manifest.dependencies,
      ...manifest.devDependencies,
    };
    assert.ok(
      Object.keys(directDependencies).every(
        (name) => !name.startsWith("@replit/"),
      ),
      `${path} must not depend on Replit packages`,
    );
  }
});
