# Website QC link replacements

These patches replace the old QC address with the owner's selected working
address, `https://qc.appliedpolicysystems.com`, in each website's actual source.
They are not application code and must not be imported into `qc_platform`.

## Verified ownership

Cloudflare Pages currently maps:

| Website                    | GitHub repository                | Production branch |
| -------------------------- | -------------------------------- | ----------------- |
| `appliedpolicysystems.com` | `Nash0984/apsllccode`            | `main`            |
| `grahamoneill.com`         | `Nash0984/graham-oneill-website` | `main`            |

GitHub code search found the old address once in each repository's default
branch, in the Tools page changed by its patch. Search indexing is not a
complete repository scan or proof of deployed content.

The inspected source blobs were:

- APS `artifacts/applied-policy-systems/src/pages/Tools.tsx`:
  `6529c91c8621054b35511c00810b5b09a6742ee3`.
- Portfolio `artifacts/personal-portfolio/src/pages/tools.tsx`:
  `2fc7459de1c54ad408ffc41e8efb31817c117918`.

Each page uses `QC_PLATFORM` for the QC tool's shared `href`. Its title link
and action button both render that value through `ToolLink`. One replacement
therefore corrects both links without changing unrelated tool destinations.

## Review branches and pull requests

The owner subsequently authorized commits on separate review branches and
pull requests, superseding the uncommitted-only restriction for these website
fixes. Both replacements are now committed on `fix/qc-application-link` in their
own repositories:

- APS: https://github.com/Nash0984/apsllccode/pull/106
- Portfolio: https://github.com/Nash0984/graham-oneill-website/pull/46

Both pull requests are drafts. Initial verification of GitHub's committed file
content and pull-request file lists confirmed exactly one insertion and one
deletion in each intended page, with each repository's `main` branch unchanged.
The portfolio PR subsequently received the matching regression-test update
described below.
The patch files here remain a reviewable record; do not reapply them to the
already corrected review branches.

Both corrected Cloudflare preview builds passed. Real-browser checks of
both preview Tools pages confirmed that the QC title link and action button
each point to `https://qc.appliedpolicysystems.com`.
Neither website has been merged, published, or changed live by this task.
Merging a website's production branch can trigger Cloudflare publication;
that is not authorized from this isolated task.

## Preview build failures

Cloudflare automatically built the review branches. Neither failure replaced
the prior successful production build.

- Portfolio: `Tools links the live SNAP quality control review platform and
states its limits` still asserted the retired address in
  `artifacts/personal-portfolio/tests/copy-voice.test.mjs`. The same PR now
  corrects that assertion. Running the selected test body against the changed
  page confirmed that the old assertion fails and the corrected assertion
  passes. Cloudflare then completed the full preview build successfully.
- APS: compilation and the reported test groups passed; `pnpm audit
--audit-level=high` then blocked the build for
  [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr).
  Its lockfile selects vulnerable `ws@8.21.0` through Wrangler/Miniflare.
  The advisory identifies `8.23.0` as the first patched release on major 8.
  This dependency issue is not caused by changing the QC URL.
  The owner approved including its correction in the APS pull request.
  Registry metadata showed that the latest Wrangler release still selected
  Miniflare with vulnerable `ws@8.21.0`. The same pull request now includes a
  narrowly scoped `ws@>=8.0.0 <8.23.0: 8.23.0` override and a pnpm-regenerated
  lockfile. The selected patched release is MIT-licensed. The regeneration
  removed the vulnerable package entry and redirected two Miniflare dependency
  references without changing unrelated package versions.
  Frozen-lockfile validation passed under Node 26 and pnpm 10.26.1, and
  `pnpm audit --audit-level=high` reported no known vulnerabilities in the
  isolated manifest snapshot. Cloudflare's complete corrected preview build
  also passed, including its dependency audit and security scan.
  No audit bypass or production-setting change was applied.

The initial APS log response ended at 1,000 lines before the error.
Repeating the read with `size=10000` returned all 1,076 available lines,
including the dependency-audit failure.

Successful corrected previews:

- APS: https://9e6b934a.apsllccode.pages.dev/tools
- Portfolio: https://2527cdcf.graham-oneill-website.pages.dev/tools

Cloudflare's latest production build for each site still points to the
previous successful production revision. Preview success does not mean that
the public website links have been replaced.

## Remaining verification and scope

- The destination served the QC sign-in screen, its JavaScript, and a healthy
  backend; protected case requests required sign-in.
- A real authenticated session and authorized application route remain unverified.
- Direct automated requests to the two website homepages returned HTTP 403.
- Product-description and demonstration-video updates are not included in these
  two narrowly scoped address replacements.
- The preferred `qc-platform.appliedpolicysystems.com` host is not restored by
  these patches. The previous `snap-review` host is not reactivated.
