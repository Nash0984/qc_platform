// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Browser entry point: opens the public glossary or the staff application.
 * @module main
 * @see docs/DESIGN_TOKENS.md
 * @remarks
 * Data handled: none
 * Access: none - bootstrap only.
 */
import {lazy, StrictMode, Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import {PUBLIC_POLICY_GLOSSARY_PATH} from '../shared/public_policy_glossary.js';
import {ErrorBoundary} from './components/app/error_boundary';
import './index.css';
import {loadDesignSystem} from './design-systems/apply';

const StaffApp = lazy(async () => {
  const [{default: App}, {ClerkRoot}] = await Promise.all([
    import('./app.tsx'),
    import('./components/app/clerk_auth'),
  ]);
  return {
    default: () => (
      <ClerkRoot>
        <App />
      </ClerkRoot>
    ),
  };
});
const PublicPolicyGlossaryPage = lazy(
  () => import('./pages/public_policy_glossary'),
);
const isPublicGlossary =
  location.pathname === PUBLIC_POLICY_GLOSSARY_PATH ||
  location.pathname === `${PUBLIC_POLICY_GLOSSARY_PATH}/`;

function renderApp() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary
        fallback={
          <main className="usa-prose mx-auto max-w-3xl px-5 py-8">
            <h1>This page could not be loaded</h1>
            <p>Reload the page to try again.</p>
            <button
              type="button"
              className="usa-button"
              onClick={() => location.reload()}
            >
              Reload the page
            </button>
          </main>
        }
      >
        <Suspense fallback={<p role="status">Loading…</p>}>
          {isPublicGlossary ? <PublicPolicyGlossaryPage /> : <StaffApp />}
        </Suspense>
      </ErrorBoundary>
    </StrictMode>,
  );
}

void loadDesignSystem().finally(renderApp);
