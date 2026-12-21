// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Serves the built web app and answers a missing API path or file with a plain 404.
 * @module routes/web
 * @remarks
 * Data handled: none - files only.
 * Access: public.
 */
import compress from "@fastify/compress";
import fstatic from "@fastify/static";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";

/** The built web app's folder: QCP_WEB_DIR, or public/ in the working folder, where `npm run build` writes it. */
export const webRootFromEnv = () =>
  resolve(process.env.QCP_WEB_DIR ?? "public");

export async function registerWebRoutes(
  app: FastifyInstance,
  root: string,
): Promise<void> {
  // The built web app. Files are looked up on each request (not listed once at startup), so a new build is served without a restart.
  // Built asset names carry a content hash, so they can be cached for a year; index.html and everything else must be re-checked every time.
  await app.register(async (web) => {
    await web.register(compress, {
      encodings: ["br", "gzip"],
      globalDecompression: false,
    });
    await web.register(fstatic, {
      root,
      dotfiles: "ignore",
      setHeaders: (reply, filePath) => {
        reply.header(
          "cache-control",
          /[\\/]assets[\\/]/.test(filePath)
            ? "public, max-age=31536000, immutable"
            : "no-cache",
        );
      },
    });
  });
  // A missing API path or a missing file (anything with an extension, such as a stale /assets/ name) is a real 404. Only page addresses fall back to the app.
  app.setNotFoundHandler((req, reply) => {
    const path = req.url.split("?")[0];
    if (path.startsWith("/api/"))
      return reply
        .status(404)
        .send({ error: "not_found", message: "Not found" });
    if (/\.[A-Za-z0-9]+$/.test(path))
      return reply.status(404).type("text/plain").send("Not found");
    return reply.sendFile("index.html");
  });
}
