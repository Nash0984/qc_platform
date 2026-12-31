// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The shape of one walkthrough clip and of each captioned step in it, shared by the clip files and the recording runner.
 * @module platform_video_clips/scene
 * @remarks
 * Data handled: invented people and households from the recording fixture; narration text.
 * Access: test-only; acts through the application's own screens and permission checks.
 */
import type { Locator, Page } from "playwright-core";
import type { Fixture, Person } from "../platform_video_fixture.js";

/** What a step may do on screen. Every action moves the visible cursor, so a viewer can follow it. */
export interface Scene {
  page: Page;
  fx: Fixture;
  password: string;
  click: (target: Locator) => Promise<void>;
  type: (target: Locator, text: string) => Promise<void>;
  /** Opens a page from the main menu. */
  menu: (key: string) => Promise<void>;
  /** Scrolls until the element is fully on screen. */
  reveal: (target: Locator) => Promise<void>;
  /** Selects a phrase inside the long block of text that matches the CSS selector and scrolls it to the upper middle of the screen, as a browser's find does. Fails if the phrase is not on screen afterwards. */
  find: (block: string, phrase: string) => Promise<void>;
  /** Moves the video's close-up to the element and outlines it, so the viewer sees the figure being discussed. */
  look: (target: Locator) => Promise<void>;
}

export interface Step {
  title: string;
  /** The caption under the title, and the words the narrator says. */
  detail: string;
  /** Navigation that happens between captions. */
  before?: (scene: Scene) => Promise<void>;
  /** Who is signed in for this step, when it is not the clip's person. */
  person?: Person;
  /** The thing the caption is about. It is on screen before the caption appears. */
  shows?: (page: Page) => Locator;
  /** What the person does while the caption is up. */
  during?: (scene: Scene) => Promise<void>;
}

export interface ClipData {
  id: string;
  title: string;
  /** Said on the title card: why this is worth watching. */
  why: string;
  /** Said on the last card: what the person gained. */
  gain: string;
  person: Person;
  /** No voice and no title or closing card; each caption stays up long enough to read. */
  silent?: boolean;
  /** Recording starts on the sign-in screen; other clips start signed in on Home. */
  fromSignIn?: boolean;
  /** Other staff whose second sign-in step is set up off camera, so account lists look like a working agency's. */
  registered?: Person[];
  /** Brings the sample data to where this person's job starts. */
  prepare?: (fx: Fixture) => Promise<void>;
  steps: Step[];
}

/** The whole tile with the agency's own payment error rate, so the outline holds the label and its figure. */
export const ownRate = (page: Page): Locator =>
  page.locator(".workspace-stat").filter({ hasText: /own rate/i });
