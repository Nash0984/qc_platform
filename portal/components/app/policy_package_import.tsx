// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Owner-controlled delivered policy import, usable before casework reference data is available.
 * @module components/app/policy_package_import
 * @remarks Data handled: package digest, counts and conflict keys only.
 * Access: owner-only UI; the server independently checks ownership.
 */
import {useState} from 'react';
import {api, errText} from '@/lib/api';
import {useApi} from '@/lib/hooks';
import {ErrorBox, Loading, Panel} from './bits';

export function PolicyPackageImport({onInstalled}: {onInstalled: () => void}) {
  const {data, error, loading, reload} = useApi<{
    digest: string;
    total: number;
    missing: number;
    conflicts: string[];
  }>('/api/policy-package');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  return (
    <Panel title="Install delivered policy rules">
      <p className="mb-4">
        Import the policy package shipped with this application. This adds
        missing rules and jurisdiction records, preserves existing rules, and
        records the import in the audit trail. It creates no accounts or case
        records. Future policy changes still use the rule-change review.
      </p>
      {loading && <Loading />}
      {error && <ErrorBox e={error} retry={() => void reload()} />}
      {data && (
        <>
          <p>
            {data.missing} missing of {data.total} packaged rules.
          </p>
          <details className="my-3">
            <summary>Package fingerprint</summary>
            <code className="break-all">{data.digest}</code>
          </details>
          {data.conflicts.length > 0 ? (
            <div>
              <p role="alert">
                {data.conflicts.length} existing rules differ. Nothing will be
                overwritten. Review those rules through Changes before
                importing.
              </p>
              <details className="my-3">
                <summary>Conflicting rule records</summary>
                <ul className="list-disc pl-6">
                  {data.conflicts.map(key => (
                    <li key={key} className="break-all">
                      {key}
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          ) : (
            <>
              <label className="my-4 flex items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={confirmed}
                  onChange={event => setConfirmed(event.target.checked)}
                />
                I approve importing this policy package into this agency
                database.
              </label>
              <button
                type="button"
                className="usa-button"
                disabled={busy || !confirmed}
                onClick={() =>
                  void (async () => {
                    setBusy(true);
                    setFailure('');
                    try {
                      await api('POST', '/api/policy-package/import', {
                        digest: data.digest,
                      });
                      onInstalled();
                      await reload();
                    } catch (e) {
                      setFailure(errText(e));
                    } finally {
                      setBusy(false);
                    }
                  })()
                }
              >
                {busy ? 'Importing rules…' : 'Import delivered policy rules'}
              </button>
            </>
          )}
        </>
      )}
      {failure && (
        <p role="alert" className="mt-4">
          {failure}
        </p>
      )}
    </Panel>
  );
}
