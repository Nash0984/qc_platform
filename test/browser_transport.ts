// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Runs browser requests against the real Fastify application without a TCP listener, and lets a browser sign in through a local OIDC server. Redirects of page loads are handed on as a page that opens the next address, because this Chromium sends a redirect that a route handler answered straight to the network, past every route.
 * @module browser_transport
 * @remarks Data handled: synthetic test requests, cookies and response bodies in memory only.
 * Access: test-only transport; all application authentication and authorization hooks still execute.
 */
import type { FastifyInstance } from "fastify";
import type { BrowserContext } from "playwright-core";
import { BASE_URL } from "./support.js";

/** The answer for a page load that the server redirected: a page that opens the next address, so the next request goes through the routes again. Cookies in the headers still apply. */
const redirectPage = (location: string) => ({
  status: 200,
  contentType: "text/html",
  body: `<!doctype html><script>location.replace(${JSON.stringify(location)})</script>`,
});

/** True for a redirect of a page load (a fetch call follows its own redirects through the routes). */
const isPageRedirect = (
  request: { isNavigationRequest(): boolean },
  status: number,
  location: string | undefined,
) =>
  request.isNavigationRequest() && status >= 300 && status < 400 && !!location;

/** Lets a page reach a real HTTP server at `origin` (a test OIDC server) and hands its redirects on as pages. */
export async function routeExternalServer(
  context: BrowserContext,
  origin: string,
) {
  await context.route(`${origin}/**`, async (route) => {
    const answer = await route.fetch({ maxRedirects: 0 });
    const location = answer.headers().location;
    if (isPageRedirect(route.request(), answer.status(), location))
      await route.fulfill({
        ...redirectPage(location),
        headers: {
          ...(answer.headers()["set-cookie"]
            ? { "set-cookie": answer.headers()["set-cookie"] }
            : {}),
        },
      });
    else await route.fulfill({ response: answer });
  });
}

export async function attachApplication(
  context: BrowserContext,
  app: FastifyInstance,
  remoteAddress?: string,
) {
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== BASE_URL) {
      await route.abort("blockedbyclient");
      return;
    }
    const headers = await request.allHeaders();
    delete headers["content-length"];
    const response = await app.inject({
      method: request.method() as "GET",
      url: `${url.pathname}${url.search}`,
      headers,
      remoteAddress,
      payload: request.postDataBuffer() ?? undefined,
    });
    const location = response.headers.location;
    if (
      isPageRedirect(
        request,
        response.statusCode,
        typeof location === "string" ? location : undefined,
      )
    ) {
      const setCookie = response.headers["set-cookie"];
      await route.fulfill({
        ...redirectPage(String(location)),
        headers: setCookie
          ? {
              "set-cookie": Array.isArray(setCookie)
                ? setCookie.join("\n")
                : String(setCookie),
            }
          : {},
      });
      return;
    }
    await route.fulfill({
      status: response.statusCode,
      headers: Object.fromEntries(
        Object.entries(response.headers)
          .filter(
            ([name, value]) =>
              value !== undefined &&
              name !== "content-length" &&
              name !== "transfer-encoding",
          )
          .map(([name, value]) => [
            name,
            Array.isArray(value) ? value.join("\n") : String(value),
          ]),
      ),
      body: response.rawPayload,
    });
  });
}
