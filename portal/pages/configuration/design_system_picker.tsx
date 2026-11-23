// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

import {useEffect, useState} from 'react';
import {Panel} from '@/components/app/bits';
import {
  prepareDesignSystem,
  previewDesignSystem,
  setSavedDesignSystem,
} from '@/design-systems/apply';
import {api, errText} from '@/lib/api';
import {useApi} from '@/lib/hooks';
import {
  DESIGN_SYSTEMS,
  DESIGN_SYSTEMS_PATH,
  isDesignSystemId,
  type DesignSystemId,
  type DesignSystemSelection,
} from '../../../shared/design_systems.js';

export function DesignSystemPicker() {
  const selection = useApi<DesignSystemSelection>(DESIGN_SYSTEMS_PATH);
  const [preview, setPreview] = useState<DesignSystemId | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState<DesignSystemId | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const current = selection.data;
  const active = current?.active;
  const chosen = preview ?? active;
  const previewing = !!chosen && chosen !== active;

  useEffect(() => {
    let current = true;
    if (chosen) {
      void prepareDesignSystem(chosen)
        .then(() => {
          if (!current) return;
          if (previewing) previewDesignSystem(chosen);
          else setSavedDesignSystem(chosen);
          setLoaded(chosen);
        })
        .catch(() => {
          if (current)
            setError(
              'The design could not be loaded. Choose another design or reload the page.',
            );
        });
    }
    return () => {
      current = false;
      previewDesignSystem();
    };
  }, [chosen, previewing]);

  return (
    <Panel title="Design system" className="mb-4">
      <p className="mb-4 max-w-prose">
        Preview an installed design here. Saving applies it for everyone in this
        agency, including on sign-in and the public benefits glossary. It does
        not change policy rules or access.
      </p>
      <p className="mb-4 max-w-prose text-sm">
        Only designs packaged in this application can be selected. Harbor is an
        included example, not the full design collection from your other
        projects. Each additional system must be installed and checked before it
        appears here.
      </p>
      {selection.loading && <p role="status">Loading the agency’s design…</p>}
      {selection.error && (
        <>
          <p role="alert">The agency’s design setting could not be loaded.</p>
          <button
            type="button"
            className="usa-button usa-button--outline"
            onClick={selection.reload}
          >
            Try again
          </button>
        </>
      )}
      {current && chosen && (
        <form
          className="grid max-w-prose gap-3"
          onSubmit={async event => {
            event.preventDefault();
            setBusy(true);
            setError('');
            setMessage('');
            try {
              const savedSelection = await api<DesignSystemSelection>(
                'PUT',
                DESIGN_SYSTEMS_PATH,
                {id: chosen},
              );
              setSavedDesignSystem(savedSelection.active);
              selection.setData(savedSelection);
              setPreview(null);
              setMessage('Design saved for this agency.');
            } catch (error) {
              setError(errText(error));
            } finally {
              setBusy(false);
            }
          }}
        >
          {current.unavailable && (
            <p role="alert">
              The previously selected design is not installed. The app is using
              QC Standard until you save an installed design.
            </p>
          )}
          <label htmlFor="agency-design-system" className="font-semibold">
            Agency design system
          </label>
          <select
            id="agency-design-system"
            aria-describedby="agency-design-summary"
            className="usa-select mt-0"
            value={chosen}
            disabled={busy}
            onChange={event => {
              const id = event.currentTarget.value;
              if (isDesignSystemId(id)) setPreview(id);
              setError('');
              setMessage('');
            }}
          >
            {DESIGN_SYSTEMS.map(system => (
              <option key={system.id} value={system.id}>
                {system.name}
              </option>
            ))}
          </select>
          <p id="agency-design-summary">
            {DESIGN_SYSTEMS.find(system => system.id === chosen)?.description}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              className="usa-button m-0"
              disabled={
                busy ||
                loaded !== chosen ||
                (!previewing && !current.unavailable)
              }
            >
              {busy ? 'Saving…' : 'Save for this agency'}
            </button>
            {previewing && (
              <button
                type="button"
                className="usa-button usa-button--outline m-0"
                disabled={busy}
                onClick={() => {
                  setPreview(null);
                  setError('');
                  setMessage('');
                }}
              >
                Cancel preview
              </button>
            )}
          </div>
          <p role="status">
            {message ||
              (previewing && !error
                ? loaded === chosen
                  ? 'Preview only. The agency’s saved design has not changed.'
                  : 'Loading design preview…'
                : '')}
          </p>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
    </Panel>
  );
}
