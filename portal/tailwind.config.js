// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tailwind CSS settings for the web app: the files to scan, the 14px minimum text size, and colors read from the USWDS tokens in index.css.
 * @module portal/tailwind.config
 * @remarks
 * Data handled: none.
 * Access: none - build configuration.
 */
/* global module, require */
/** @type {import('tailwindcss').Config} */
const c = v =>
  `color-mix(in srgb, var(${v}) calc(<alpha-value> * 100%), transparent)`;
module.exports = {
  darkMode: ['class'],
  content: [
    './index.html',
    './{components,lib,pages}/**/*.{js,ts,jsx,tsx}',
    './*.{ts,tsx}',
  ],
  theme: {
    extend: {
      // Nothing on screen is smaller than 14px (USWDS minimum for supporting text).
      fontSize: {xs: ['0.875rem', '1.25rem'], sm: ['0.875rem', '1.25rem']},
      colors: {
        ok: {DEFAULT: c('--ok'), soft: c('--ok-soft')},
        warn: {DEFAULT: c('--warn'), soft: c('--warn-soft')},
        bad: {DEFAULT: c('--bad'), soft: c('--bad-soft')},
        info: {DEFAULT: c('--info'), soft: c('--info-soft')},
        rail: {DEFAULT: c('--rail'), fg: c('--rail-fg')},
        border: c('--border'),
        input: c('--input'),
        ring: c('--ring'),
        background: c('--background'),
        foreground: c('--foreground'),
        primary: {
          DEFAULT: c('--primary'),
          foreground: c('--primary-foreground'),
        },
        secondary: {
          DEFAULT: c('--secondary'),
          foreground: c('--secondary-foreground'),
        },
        destructive: {
          DEFAULT: c('--destructive'),
          foreground: c('--destructive-foreground'),
        },
        muted: {
          DEFAULT: c('--muted'),
          foreground: c('--muted-foreground'),
        },
        accent: {
          DEFAULT: c('--accent'),
          foreground: c('--accent-foreground'),
        },
        popover: {
          DEFAULT: c('--popover'),
          foreground: c('--popover-foreground'),
        },
        card: {
          DEFAULT: c('--card'),
          foreground: c('--card-foreground'),
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      keyframes: {
        'accordion-down': {
          from: {height: '0'},
          to: {height: 'var(--radix-accordion-content-height)'},
        },
        'accordion-up': {
          from: {height: 'var(--radix-accordion-content-height)'},
          to: {height: '0'},
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};
