// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The OpenAPI 3.2.1 document head for the platform's API: version, title, contact, license, servers, tags, the ways a caller proves who it is, the shared error replies the gate sends, and the step that lists those replies on every operation. It imports no routes, services or database, so the contract generator can load it without starting the platform.
 * @module api/openapi
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: none; configuration values only (product name, help email, web address).
 * Access: none; read by the app at start and by scripts/api_spec.ts.
 */
import {readFileSync} from 'node:fs';
import {z} from 'zod';
import type {
  FastifyDynamicSwaggerOptions,
  SwaggerTransform,
  SwaggerTransformObject,
} from '@fastify/swagger';
import type {AgencyConfig} from '../config.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** The route answers without a session or service key. The gate and the API contract both read this flag. */
    public?: boolean;
    /** A request body included in the API contract without validating it before the authentication gate. */
    openapiBody?: z.ZodType;
  }
}

/** The latest published OpenAPI Specification on 2026-10-17 (spec.openapis.org/oas/v3.2.1). */
export const OPENAPI_VERSION = '3.2.1';

const pkg = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as {version: string};

/** Route areas, each a tag in the document. Every route's `tags` must name one of these. */
export const TAGS = [
  {
    name: 'health',
    description:
      'Whether the service is up, and the settings the sign-in page needs.',
  },
  {
    name: 'auth',
    description:
      'Signing in and out, multi-factor sign-in, passkeys, and State identity providers.',
  },
  {
    name: 'admin',
    description:
      'Accounts, roles, service keys, break-glass access and account reviews.',
  },
  {
    name: 'reference',
    description: 'Codes, lists and other fixed reference data.',
  },
  {
    name: 'cases',
    description:
      'QC review cases: intake, assignment, review work, findings and supervisory review.',
  },
  {
    name: 'documents',
    description: 'Case documents, benefits mail intake, and document checks.',
  },
  {
    name: 'sample',
    description: 'The monthly QC sample list and payment error rates.',
  },
  {
    name: 'federal',
    description:
      'Transmittals to FNA, federal re-review, disputes and arbitration.',
  },
  {
    name: 'qa',
    description:
      'Quality assurance reviews, audits, follow-up and corrective actions.',
  },
  {
    name: 'screening',
    description: 'The extra check list, pre-approval checks and flag lists.',
  },
  {
    name: 'rules',
    description:
      'The rule store, rule changes, the policy manual and policy chat.',
  },
  {
    name: 'llm',
    description:
      'Shared settings for language-model-assisted services and providers.',
  },
  {
    name: 'letters',
    description: 'Letters, notices, notifications and language access.',
  },
  {name: 'training', description: 'Training modules and assignments.'},
  {
    name: 'reports',
    description: 'Reports, analytics, alerts and operations.',
  },
  {
    name: 'integrations',
    description:
      'Connections to State systems: eligibility extracts and SCIM provisioning.',
  },
] as const;

/** The reply the gate and the routes send for a refused or failed request. `error` is a stable code; `message` is for people. Registered as the "Error" component. */
z.object({
  error: z
    .string()
    .describe('Stable machine code, such as unauthenticated or invalid_input.'),
  message: z.string().describe('Plain-language reason, safe to show a person.'),
  detail: z
    .unknown()
    .optional()
    .describe('Extra structured detail some errors carry.'),
}).meta({id: 'Error'});

const errorResponse = (description: string, code: string) => ({
  description,
  content: {
    'application/json': {
      schema: {$ref: '#/components/schemas/Error'},
      example: {error: code, message: description},
    },
  },
});

export function documentHead(cfg: AgencyConfig, baseUrl: string) {
  return {
    openapi: OPENAPI_VERSION,
    info: {
      title: `${cfg.brand.product} API`,
      version: pkg.version,
      summary: `The ${cfg.brand.product} API for SNAP quality control reviews.`,
      description:
        'Every route except the health check, the sign-in routes and this contract needs a signed-in session or a service key. A session also needs the CSRF header on every change.',
      contact: {
        name: cfg.brand.agency,
        ...(cfg.brand.helpEmail ? {email: cfg.brand.helpEmail} : {}),
        ...(cfg.brand.webAddress ? {url: cfg.brand.webAddress} : {}),
      },
      license: {name: 'Proprietary', identifier: 'LicenseRef-Proprietary'},
    },
    servers: [
      {url: new URL(baseUrl).origin, description: cfg.brand.jurisdictionName},
    ],
    tags: TAGS.map(t => ({...t})),
    components: {
      securitySchemes: {
        session: {
          type: 'apiKey',
          in: 'cookie',
          name: cfg.auth.session.cookie,
          description:
            'HttpOnly session cookie set at sign-in (NIST SP 800-63B-4 sec. 5). Over https it takes the __Host- prefix.',
        },
        csrf: {
          type: 'apiKey',
          in: 'header',
          name: 'x-csrf-token',
          description:
            'The CSRF token returned at sign-in. Required with the session on every request that is not GET or HEAD.',
        },
        serviceKey: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'qcp_ service key',
          description:
            'A service key issued by an administrator (RFC 6750 bearer token). Not accepted on /api/auth routes.',
        },
        scimToken: {
          type: 'http',
          scheme: 'bearer',
          description:
            'The SCIM provisioning token for the State identity provider (RFC 7644). Used on /scim/v2 only.',
        },
        clerkSession: {
          type: 'apiKey',
          in: 'cookie',
          name: '__session',
          description:
            'A Clerk session cookie verified by the backend SDK, including its signature, issuer, expiry and authorized party. Clerk-configured suffixed __session cookies are also accepted. Used only to exchange a linked provider identity for a QC Platform session; browser bearer tokens are not accepted.',
        },
      },
      responses: {
        BadRequest: errorResponse('The request is not valid.', 'invalid_input'),
        Unauthenticated: errorResponse('Sign in required.', 'unauthenticated'),
        Forbidden: errorResponse(
          'You do not have permission for this.',
          'forbidden',
        ),
        NotFound: errorResponse('Not found.', 'not_found'),
        RateLimited: errorResponse(
          'Too many requests. Wait and try again.',
          'rate_limited',
        ),
        ServerError: errorResponse(
          'Something went wrong on our side.',
          'server_error',
        ),
      },
    },
  } satisfies NonNullable<FastifyDynamicSwaggerOptions['openapi']>;
}

/** The first path segment after /api/ (or "scim") for each tag. A route may set its own `tags` instead. */
const AREA: Record<string, (typeof TAGS)[number]['name']> = {
  health: 'health',
  config: 'health',
  'how-it-works': 'health',
  help: 'health',
  auth: 'auth',
  access: 'admin',
  'access-reviews': 'admin',
  admin: 'admin',
  audit: 'admin',
  'break-glass': 'admin',
  users: 'admin',
  security: 'admin',
  grades: 'admin',
  gates: 'admin',
  reference: 'reference',
  'document-types': 'reference',
  'data-dictionary': 'reference',
  'verification-sources': 'reference',
  'model-sources': 'reference',
  'ai-governance': 'admin',
  cases: 'cases',
  board: 'cases',
  intake: 'cases',
  members: 'cases',
  persons: 'cases',
  findings: 'cases',
  'chat-facts': 'cases',
  'my-tasks': 'cases',
  hitl: 'cases',
  workload: 'cases',
  'wage-data': 'cases',
  'income-settings': 'cases',
  documents: 'documents',
  'document-scans': 'documents',
  mailroom: 'documents',
  'document-disposals': 'documents',
  'document-flags': 'documents',
  'document-requirements': 'documents',
  'document-retention': 'documents',
  'document-screening': 'documents',
  sample: 'sample',
  'payment-error-rate': 'sample',
  'cost-share': 'sample',
  transmittals: 'federal',
  disputes: 'federal',
  hearings: 'federal',
  'hearing-continuances': 'federal',
  qa: 'qa',
  'corrective-actions': 'qa',
  coaching: 'qa',
  'second-look': 'screening',
  'pre-approval': 'screening',
  rules: 'rules',
  'rule-changes': 'rules',
  manual: 'rules',
  'policy-chat': 'rules',
  'policy-documents': 'rules',
  llm: 'llm',
  letters: 'letters',
  'letter-batches': 'letters',
  'letter-templates': 'letters',
  notices: 'letters',
  'notice-settings': 'letters',
  notifications: 'letters',
  'language-access': 'letters',
  calls: 'letters',
  callbacks: 'letters',
  training: 'training',
  reports: 'reports',
  analytics: 'reports',
  alerts: 'reports',
  'alert-rules': 'reports',
  'alert-preferences': 'reports',
  ops: 'reports',
  assurance: 'reports',
  iee: 'integrations',
  scim: 'integrations',
};

export function tagFor(url: string): string | undefined {
  const seg = url.startsWith('/scim/') ? 'scim' : url.split('/')[2];
  return AREA[seg ?? ''];
}

/** Operations whose route sets its own rate limit, as "method /path". Rate limiting is per route (`global: false`), so only these can answer 429. Filled while the contract is built and read when the finished document is checked. */
const rateLimited = new Set<string>();

// Turns a route address into the OpenAPI form. In "/api/cases/:id" it matches ":id" and captures "id", so the address becomes "/api/cases/{id}"; "/api/cases" has none.
// https://regex101.com/?flavor=javascript&regex=%3A%28%5Cw%2B%29&flags=g&testString=%2Fapi%2Fcases%2F%3Aid%0A%2Fapi%2Fcases
const ROUTE_PARAM = /:(\w+)/g;
const openapiPath = (url: string): string => url.replace(ROUTE_PARAM, '{$1}');
const operationKey = (method: string, path: string): string =>
  `${method.toLowerCase()} ${path}`;

/**
 * Wraps the zod transform: a route with no `tags` gets its area's tag, a route marked `config: { public: true }` gets no security, and a SCIM route
 * needs the SCIM token. Security follows the gate, so the contract says what the gate does. A route with its own rate limit is noted for withContractReplies.
 */
export function withContractDefaults(
  transform: SwaggerTransform,
): SwaggerTransform {
  return arg => {
    const isPublic = arg.route?.config?.public === true;
    const openapiBody = arg.route?.config?.openapiBody;
    const out = transform(
      openapiBody ? {...arg, schema: {...arg.schema, body: openapiBody}} : arg,
    );
    const schema = {...(out.schema ?? {})};
    const url: string = out.url ?? arg.url;
    if (!schema.tags) {
      const tag = tagFor(url);
      if (tag) schema.tags = [tag];
    }
    if (schema.security === undefined) {
      if (url.startsWith('/scim/')) schema.security = [{scimToken: []}];
      else if (isPublic) schema.security = [];
    }
    if (arg.route?.config?.rateLimit)
      for (const method of [arg.route.method].flat())
        rateLimited.add(operationKey(method, openapiPath(url)));
    return {...out, schema};
  };
}

/** Each error reply code and the shared reply in `components.responses` that describes it. */
const REPLY_COMPONENT = {
  '400': 'BadRequest',
  '401': 'Unauthenticated',
  '403': 'Forbidden',
  '429': 'RateLimited',
  '500': 'ServerError',
} as const;
type ReplyCode = keyof typeof REPLY_COMPONENT;

type OperationKind = 'protected' | 'public' | 'scim';

/**
 * The replies the gate and the error handler send to every operation of a kind (routes/gate.ts): a protected route is refused with 401 (no session, or a
 * key or provider check failed) or 403 (CSRF header, second sign-in step), and any route can fail with 500. A SCIM route answers in SCIM's own error format
 * (RFC 7644 sec. 3.12), which the shared replies do not describe, so it gets none here.
 */
const GATE_REPLIES = {
  protected: ['401', '403', '500'],
  public: ['500'],
  scim: [],
} as const satisfies Record<OperationKind, readonly ReplyCode[]>;

const SAFE_METHODS = new Set(['get', 'head', 'options']);
const HTTP_METHODS: readonly string[] = [
  'get',
  'head',
  'options',
  'put',
  'post',
  'delete',
  'patch',
];
const SCIM_PREFIX = '/scim/';

interface Operation {
  readonly responses?: Readonly<Record<string, unknown>>;
  readonly security?: readonly unknown[];
  readonly parameters?: readonly unknown[];
  readonly requestBody?: unknown;
}

const kindOf = (path: string, op: Operation): OperationKind => {
  if (path.startsWith(SCIM_PREFIX)) return 'scim';
  return Array.isArray(op.security) && !op.security.length
    ? 'public'
    : 'protected';
};

/** A route that reads a path value, a query value or a body is checked by its schema, and the error handler answers a failed check with 400 (routes/gate.ts). */
const takesInput = (op: Operation): boolean =>
  Boolean(op.requestBody) || Boolean(op.parameters?.length);

/** Adds the gate's shared replies to an operation, keeping any reply the route already declares. */
function withGateReplies(
  path: string,
  method: string,
  op: Operation,
): Operation {
  const kind = kindOf(path, op);
  const upperMethod = method.toLowerCase();
  let security: readonly unknown[];
  if (kind === 'public') security = [];
  else if (kind === 'scim') security = [{scimToken: []}];
  else if (path === '/api/auth/clerk/session') security = [{clerkSession: []}];
  else {
    const session = SAFE_METHODS.has(upperMethod)
      ? {session: []}
      : {session: [], csrf: []};
    security = path.startsWith('/api/auth/')
      ? [session]
      : [session, {serviceKey: []}];
  }
  if (kind === 'scim') return {...op, security};
  const codes: ReplyCode[] = [...GATE_REPLIES[kind]];
  if (takesInput(op)) codes.push('400');
  if (rateLimited.has(operationKey(method, path))) codes.push('429');
  const added = Object.fromEntries(
    codes
      .filter(code => !(code in (op.responses ?? {})))
      .map(code => [
        code,
        {$ref: `#/components/responses/${REPLY_COMPONENT[code]}`},
      ]),
  );
  return {...op, security, responses: {...op.responses, ...added}};
}

/**
 * Wraps the document transform so every operation lists the error replies the gate and the error handler send, as references to the shared replies.
 * It runs on the finished document (the swagger plugin's `transformObject`) because a route's own `response` map cannot point at `components.responses`.
 */
export function withContractReplies(
  transformObject: SwaggerTransformObject,
): SwaggerTransformObject {
  return arg => {
    // The swagger plugin hands back a plain OpenAPI document; only its paths are read here.
    const doc = transformObject(arg) as {
      paths?: Record<string, Record<string, unknown>>;
    };
    const paths = Object.fromEntries(
      Object.entries(doc.paths ?? {}).map(([path, item]) => [
        path,
        Object.fromEntries(
          Object.entries(item).map(([method, op]) => [
            method,
            HTTP_METHODS.includes(method)
              ? withGateReplies(path, method, op as Operation)
              : op,
          ]),
        ),
      ]),
    );
    return {...doc, paths};
  };
}
