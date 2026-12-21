// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the website video section at phone, tablet and desktop sizes.
 * @module platform_video_gallery.browser
 * @remarks
 * Data handled: local generated walkthrough media and browser measurements; no server, account or database access.
 * Access: local browser verification of the shared website embed.
 */
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, extname } from "node:path";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";

test("website video embeds play and fit phone, tablet and desktop", async () => {
  const directory = resolve("generated-artifacts/platform-videos");
  const bundle = await build({
    stdin: {
      contents: `import React from 'react'; import {createRoot} from 'react-dom/client';
import {QcPlatformVideos} from './generated-artifacts/platform-videos/sites/qc-platform-videos.tsx';
createRoot(document.getElementById('root')).render(<QcPlatformVideos/>);`,
      resolveDir: process.cwd(),
      loader: "tsx",
    },
    nodePaths: [resolve("portal/node_modules")],
    define: { "import.meta.env.BASE_URL": '"/"' },
    bundle: true,
    write: false,
    jsx: "automatic",
    format: "iife",
  });
  const html = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>QC Platform video walkthroughs</title>
<style>body{font:17px/1.5 system-ui;margin:0;padding:20px;color:#182b3a;background:#f8fafb}main{max-width:960px;margin:auto}summary{cursor:pointer;padding:12px 0}a{color:#175b85}video{background:#102b3f}p{max-width:75ch}:focus-visible{outline:3px solid #175b85;outline-offset:3px}</style>
<main><h1>QC Platform video walkthroughs</h1><div id="root"></div></main><script>${bundle.outputFiles[0].text}</script></html>`;
  const browser = await chromium.launch(pdfBrowserOptions());
  const context = await browser.newContext();
  const errors: string[] = [];
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== "https://video-review.example.test")
      return route.abort();
    if (url.pathname === "/")
      return route.fulfill({ contentType: "text/html", body: html });
    const name = url.pathname.split("/").pop()!;
    if (!/^[a-z0-9-]+\.(mp4|jpg|vtt|txt)$/.test(name)) return route.abort();
    const types: Record<string, string> = {
      ".mp4": "video/mp4",
      ".jpg": "image/jpeg",
      ".vtt": "text/vtt",
      ".txt": "text/plain",
    };
    await route.fulfill({
      contentType: types[extname(name)],
      body: readFileSync(resolve(directory, name)),
    });
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  const measurements = [];
  try {
    for (const width of [390, 768, 1280]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto("https://video-review.example.test/");
      await page
        .getByRole("region", { name: "QC Platform video walkthroughs" })
        .waitFor();
      const dimensions = await page.evaluate<{
        page: number;
        viewport: number;
        video: number;
      }>(`({
        page: document.documentElement.scrollWidth,
        viewport: innerWidth,
        video: document.querySelector('video').getBoundingClientRect().width,
      })`);
      assert.ok(
        dimensions.page <= dimensions.viewport,
        "No horizontal overflow",
      );
      await page.screenshot({
        path: `${directory}/website-${width}.jpg`,
        fullPage: true,
      });
      measurements.push({ width, ...dimensions });
    }
    await page
      .locator("summary")
      .filter({ hasText: "Watch a focused walkthrough" })
      .focus();
    await page.keyboard.press("Enter");
    await page
      .locator("summary")
      .filter({ hasText: "Reviewer: document and submit a case" })
      .focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.locator('a[href$=".txt"]').count(), 11);
    assert.equal(
      await page
        .getByRole("link", { name: "Read the scene descriptions" })
        .count(),
      2,
      "Only the overview and expanded reviewer transcript are exposed",
    );
    const playing = await page
      .locator("video")
      .first()
      .evaluate(async (video) => {
        const element = video as unknown as {
          muted: boolean;
          play(): Promise<void>;
          pause(): void;
          currentTime: number;
          videoWidth: number;
          error?: { message: string };
        };
        element.muted = true;
        await element.play();
        await new Promise((resolve) => setTimeout(resolve, 800));
        const result = {
          time: element.currentTime,
          width: element.videoWidth,
          error: element.error?.message,
        };
        element.pause();
        return result;
      });
    assert.ok(playing.time > 0 && playing.width === 1440 && !playing.error);
    assert.deepEqual(errors, []);
    writeFileSync(
      `${directory}/website-verification.json`,
      JSON.stringify(
        { measurements, playing, keyboardDetails: true, errors },
        null,
        2,
      ),
    );
  } finally {
    await context.close();
    await browser.close();
  }
});
