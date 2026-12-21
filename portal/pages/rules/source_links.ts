// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the web address of a saved source file or revision in its GitHub repository, and refuses a record whose owner, repository, revision or path could point somewhere else.
 * @module pages/rules/source_links
 * @remarks Data handled: repository names, revisions and paths already shown on the Rules source inventory page; no personal data.
 * Access: browser code with no network calls.
 */

/** Saved sources are GitHub repositories by definition (the server's repository census is keyed `github`), so this is the one place the host is named. */
const SOURCE_HOST = "https://github.com";
const NAME = /^[a-zA-Z0-9_.-]+$/;
const isName = (part: string) =>
  NAME.test(part) && part !== "." && part !== "..";

/** The page of one saved revision, or null when the owner/name or the 40-character revision is not well formed. */
export function revisionUrl(
  repository: string,
  revision: string,
): string | null {
  const parts = repository.split("/");
  if (parts.length !== 2 || !parts.every(isName)) return null;
  if (!/^[a-f0-9]{40}$/.test(revision)) return null;
  return `${SOURCE_HOST}/${parts.map(encodeURIComponent).join("/")}/tree/${revision}`;
}

/** The page of one saved file at a revision, or null when any part is not well formed. */
export function fileUrl(
  repository: string,
  revision: string,
  path: string,
): string | null {
  const base = revisionUrl(repository, revision);
  if (!base || !path) return null;
  const segments = path.split("/");
  if (segments.some((part) => !part || part === "." || part === ".."))
    return null;
  return `${base.replace("/tree/", "/blob/")}/${segments.map(encodeURIComponent).join("/")}`;
}
