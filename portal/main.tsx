// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Browser entry point: loads the app stylesheet (index.css, which imports USWDS and Tailwind) and mounts the App component.
 * @module main
 * @see docs/DESIGN_TOKENS.md
 * @remarks
 * Data handled: none
 * Access: none - bootstrap only.
 */
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import './index.css';
import App from './app.tsx';
import {ClerkRoot} from './components/app/clerk_auth';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ClerkRoot>
      <App />
    </ClerkRoot>
  </StrictMode>,
);
