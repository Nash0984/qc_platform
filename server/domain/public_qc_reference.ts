// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads the verified public SNAP reference projection and maps documented covariates separately from labels.
 * @module domain/public_qc_reference
 * @remarks
 * Data handled: verified public SNAP quality-control record fields, documented covariates, labels and source provenance.
 * Access: local reference-analysis command only; reads verified public releases and never queries an agency database.
 */
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {join} from 'node:path';
import {z} from 'zod';
import {
  FEATURE_NAMES,
  type Feature,
  type FeatureSet,
} from './second_look_features.js';
import type {LabelledCase} from './second_look_backtest.js';
import {qcError} from './labelled_cases.js';
import {packageRoot} from './second_look_rules.js';

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const receiptSchema = z
  .object({
    schema_version: z.literal(1),
    id: z.string().min(1),
    kind: z.literal('verified_usda_public_reference'),
    program: z.literal('SNAP'),
    input_manifest_sha256: digest,
    build_manifest_sha256: digest,
    dataset_sha256: digest,
    rows: z.number().int().positive(),
    source_years: z.array(
      z.object({
        year: z.number().int(),
        rows: z.number().int().positive(),
      }),
    ),
  })
  .passthrough();
const headerSchema = z
  .object({
    type: z.literal('manifest'),
    receipt: receiptSchema,
    receipt_sha256: digest,
    population: z.string(),
    source_exclusions: z.array(z.unknown()),
    scope: z
      .object({
        tenant_records: z.literal(0),
        models_activated: z.literal(0),
        agency_validation: z.literal(false),
        real_world_impact_measured: z.literal(false),
        population_estimates_produced: z.literal(false),
      })
      .strict(),
    sources: z.array(
      z
        .object({
          id: z.string().min(1),
          fiscal_year: z.number().int(),
          rows: z.number().int().positive(),
          archive_url: z.string().url(),
          archive_sha256: digest,
          csv_sha256: digest,
          document_url: z.string().url(),
          document_sha256: digest,
          document_cover_date: z.string(),
          feature_missing: z
            .object({
              CERTHHSZ: z.number().int().nonnegative(),
              LASTCERT: z.number().int().nonnegative(),
            })
            .strict(),
          version_notes: z.string(),
        })
        .strict(),
    ),
  })
  .strict();
const rowSchema = z
  .object({
    type: z.literal('row'),
    SOURCE_RELEASE: z.string().min(1),
    SOURCE_YEAR: z.number().int(),
    SOURCE_RECORD: z.number().int().positive(),
    YRMONTH: z.string().regex(/^\d{4}(0[1-9]|1[0-2])$/),
    STATE: z.string().regex(/^\d+$/),
    CERTHHSZ: z.string().nullable(),
    LASTCERT: z.string().nullable(),
    STATUS: z.enum(['1', '2', '3']),
    AMTERR: z.string().regex(/^-?\d+(?:\.\d+)?$/),
  })
  .strict();

export type PublicReferenceHeader = z.infer<typeof headerSchema>;
export type PublicReferenceRow = z.infer<typeof rowSchema>;
export interface PublicReferenceData {
  header: PublicReferenceHeader;
  years: Map<number, LabelledCase[]>;
}

/** Reported unit size and USDA-constructed certification age; no outcome-based input repair. */
export function publicReferenceCase(input: unknown): LabelledCase {
  const row = rowSchema.parse(input);
  const sourceFiscalYear =
    Number(row.YRMONTH.slice(0, 4)) +
    (Number(row.YRMONTH.slice(4)) >= 10 ? 1 : 0);
  if (sourceFiscalYear !== row.SOURCE_YEAR)
    throw new Error(
      'Public-reference sample month is outside its fiscal-year source',
    );
  const unavailable: Feature = {
    ok: false,
    needs: [
      'Original certified agency input is not established by this public reference projection',
    ],
  };
  const features = Object.fromEntries(
    FEATURE_NAMES.map(name => [name, unavailable]),
  ) as FeatureSet;
  const numeric = (value: string | null, minimum: number): Feature => {
    if (value === null || !/^\d+$/.test(value)) return unavailable;
    const number = Number(value);
    return Number.isSafeInteger(number) && number >= minimum
      ? {ok: true, value: number}
      : unavailable;
  };
  features.HH_size_n = numeric(row.CERTHHSZ, 1);
  features.months_since_cert_n = numeric(row.LASTCERT, 0);
  const amount = Math.abs(Number(row.AMTERR));
  if (
    !Number.isFinite(amount) ||
    !Number.isSafeInteger(Math.round(amount * 100))
  )
    throw new Error('Public-reference outcome amount is not representable');
  const error = qcError(
    Number(row.STATUS),
    Math.round(amount * 100),
    null,
    'any_variance',
  );
  if (error === 'no_tolerance')
    throw new Error(
      'Public-reference target unexpectedly requested a policy tolerance',
    );
  const hh = features.HH_size_n;
  return {
    key: `${row.SOURCE_RELEASE}:${row.SOURCE_RECORD}`,
    month: `${row.YRMONTH.slice(0, 4)}-${row.YRMONTH.slice(4)}`,
    features,
    error,
    errorDollars: amount,
    groups: {
      public_state_fips: row.STATE,
      household: hh.ok
        ? hh.value === 1
          ? '1'
          : hh.value <= 3
            ? '2-3'
            : '4+'
        : 'unavailable',
    },
    ...(row.STATUS === '1'
      ? {}
      : {
          errorDirection:
            row.STATUS === '2' ? ('over' as const) : ('under' as const),
        }),
  };
}

/** Read only the receipt-verified public dataset; never inherit database credentials. */
export async function loadPublicReference(
  directory: string,
): Promise<PublicReferenceData> {
  const child = spawn(
    'python3',
    ['-I', join(packageRoot(), 'ml_pipeline/export_public_qc.py'), directory],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 300_000,
      killSignal: 'SIGKILL',
      env: {
        PATH: process.env.PATH,
        OMP_NUM_THREADS: '1',
        OPENBLAS_NUM_THREADS: '1',
      },
    },
  );
  child.stderr.resume();
  const lines = createInterface({input: child.stdout, crlfDelay: Infinity});
  let header: PublicReferenceHeader | undefined;
  const years = new Map<number, LabelledCase[]>();
  const ordinals = new Map<string, number>();
  let count = 0;
  const completed = new Promise<void>((resolve, reject) => {
    child.once('error', () =>
      reject(new Error('Public-reference projection could not start')),
    );
    child.once('close', code =>
      code === 0
        ? resolve()
        : reject(
            new Error(
              'Public-reference projection failed its integrity checks',
            ),
          ),
    );
  });
  try {
    await Promise.all([
      completed,
      (async () => {
        for await (const line of lines) {
          if (line.length > 1024 * 1024)
            throw new Error(
              'Public-reference projection line exceeds its size limit',
            );
          const value: unknown = JSON.parse(line);
          if (!header) {
            header = headerSchema.parse(value);
            continue;
          }
          const row = rowSchema.parse(value);
          const source = header.sources.find(s => s.id === row.SOURCE_RELEASE);
          if (
            source?.fiscal_year !== row.SOURCE_YEAR ||
            row.SOURCE_RECORD !== (ordinals.get(source?.id ?? '') ?? 0) + 1
          )
            throw new Error(
              'Public-reference source identity or ordinal is inconsistent',
            );
          if (row.SOURCE_RECORD > source.rows)
            throw new Error(
              'Public-reference period or source count is inconsistent',
            );
          ordinals.set(source.id, row.SOURCE_RECORD);
          const cases = years.get(row.SOURCE_YEAR) ?? [];
          cases.push(publicReferenceCase(row));
          years.set(row.SOURCE_YEAR, cases);
          count++;
        }
      })(),
    ]);
    if (
      !header ||
      count !== header?.receipt.rows ||
      header?.sources.some(s => ordinals.get(s.id) !== s.rows)
    )
      throw new Error('Public-reference projection is incomplete');
    return {header, years};
  } finally {
    lines.close();
    if (child.exitCode === null) child.kill('SIGKILL');
  }
}
