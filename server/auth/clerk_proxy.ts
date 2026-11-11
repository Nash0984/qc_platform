// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Fastify adapter for Replit's Clerk raw-byte production proxy.
 * @module auth/clerk_proxy
 * @remarks
 * Data handled: opaque Clerk requests/responses; never logged. Secret goes only to the fixed Clerk upstream.
 * Access: public Clerk frontend API, installed before parsing or the QC session gate.
 */
import middie from '@fastify/middie';
import {createProxyMiddleware} from 'http-proxy-middleware';
import type {FastifyInstance} from 'fastify';
import type {IncomingMessage, ServerResponse} from 'node:http';

export const CLERK_PROXY_PATH = '/api/__clerk';

export async function installClerkProxy(app: FastifyInstance, baseUrl: string) {
  if (process.env.NODE_ENV !== 'production' || !process.env.CLERK_SECRET_KEY)
    return;
  const secretKey = process.env.CLERK_SECRET_KEY;
  const origin = new URL(baseUrl);
  const proxy = createProxyMiddleware<IncomingMessage, ServerResponse>({
    target: 'https://frontend-api.clerk.dev',
    changeOrigin: true,
    selfHandleResponse: true,
    pathRewrite: path => path.replace(new RegExp(`^${CLERK_PROXY_PATH}`), ''),
    on: {
      proxyReq: (proxyReq, req) => {
        // Canonical deployment origin, never a caller-controlled forwarded host.
        proxyReq.setHeader(
          'Clerk-Proxy-Url',
          `${origin.origin}${CLERK_PROXY_PATH}`,
        );
        proxyReq.setHeader('Clerk-Secret-Key', secretKey);
        if (req.socket.remoteAddress)
          proxyReq.setHeader('X-Forwarded-For', req.socket.remoteAddress);
      },
      proxyRes: (proxyRes, req, res) => {
        const headers = {...proxyRes.headers};
        delete headers['transfer-encoding'];
        delete headers.connection;
        delete headers['keep-alive'];
        const status = proxyRes.statusCode ?? 502;
        if (status < 200 || status === 204) delete headers['content-length'];
        const bodyless =
          req.method === 'HEAD' ||
          status < 200 ||
          status === 204 ||
          status === 304;
        if (headers['content-length'] !== undefined || bodyless) {
          res.writeHead(status, headers);
          proxyRes.on('error', () => res.destroy());
          proxyRes.pipe(res);
          return;
        }
        const chunks: Buffer[] = [];
        proxyRes.on('data', (chunk: Buffer) => chunks.push(chunk));
        proxyRes.on('end', () => {
          const body = Buffer.concat(chunks);
          headers['content-length'] = String(body.length);
          res.writeHead(status, headers);
          res.end(body);
        });
        proxyRes.on('error', () => {
          if (!res.headersSent) res.writeHead(502, {'content-length': '0'});
          res.end();
        });
      },
      error: (_err, _req, res) => {
        if ('writeHead' in res && !res.headersSent)
          res.writeHead(502, {'content-length': '0'});
        res.end();
      },
    },
  });
  await app.register(middie);
  app.use(
    (
      req: IncomingMessage,
      res: ServerResponse,
      next: (error?: unknown) => void,
    ) => {
      if (
        req.url?.split('?')[0] === CLERK_PROXY_PATH ||
        req.url?.startsWith(`${CLERK_PROXY_PATH}/`)
      ) {
        void Promise.resolve(proxy(req, res, next)).catch(next);
        return;
      }
      return next();
    },
  );
}
