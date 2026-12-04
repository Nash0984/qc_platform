# Workspace loading performance

Measured on December 3, 2026, using production Vite builds and Chromium
155.0.8059.79. These are controlled browser comparisons, not physical agency
device measurements, government certification, field INP, or Lighthouse TTI.

## Method

The original route-loading comparison used these owner-approved profiles:

| Profile            | Viewport   | Download/upload | Latency | CPU slowdown |
| ------------------ | ---------- | --------------- | ------- | ------------ |
| Desktop            | 1365 × 900 | 10 Mbps         | 40 ms   | 1×           |
| Constrained laptop | 1365 × 900 | 1.6 Mbps        | 150 ms  | 4×           |
| Phone              | 390 × 844  | 1.6 Mbps        | 150 ms  | 4×           |

Each profile ran three times before and three times after the change. The
benchmark uses real local HTTP and the actual application server, with isolated
fictional accounts and records. Password sign-in and browser passkey enrollment
create normal server sessions. Authentication responses are not intercepted.
The HTTP cache is disabled; repeat workspace switches reuse evaluated modules.
Backend password hashing uses the existing test fixture settings, so these
results do not benchmark deployment authentication capacity.

Readiness is a custom task measurement: working sign-in input; signed-in Home
with a working finder; Cases with a working search; or the destination heading
for Account/Home, followed by two animation frames. Switch times include
clicking the real navigation and opening the mobile menu where necessary.
They do not measure completion of every action within a workspace.

The historical baseline below used uncompressed assets. The current application
server negotiates Brotli or gzip compression. The benchmark checks response
headers against encoded and decoded body sizes and applies download limits to
encoded bytes, as defined by [W3C Resource Timing](https://www.w3.org/TR/resource-timing/#dom-performanceresourcetiming-encodedbodysize).
A deployment proxy may change compression and absolute transfer times. Browser
resource transfer measurements below exclude the top-level HTML document and
include API responses, fonts, styles, images, and JavaScript. JavaScript body
sizes exclude response headers. This small fixture evaluates loading and
navigation, not high-volume case processing.

The first baseline run completed desktop/laptop measurements. Phone measurements
were rerun against the same unchanged build after correcting the benchmark's
wait for the desktop navigation, which is intentionally hidden on phones.
Baseline application source: `634bc659`. No performance samples from failed
harness runs were included in the phone results.

## Results

Times are medians of three runs, in seconds.

| Profile            | Sign-in ready before → after | Signed-in Home ready before → after | Startup improvement |
| ------------------ | ---------------------------- | ----------------------------------- | ------------------- |
| Desktop            | 2.667 → 1.669                | 2.857 → 1.822                       | 36.2%               |
| Constrained laptop | 13.309 → 7.887               | 14.412 → 9.263                      | 35.7%               |
| Phone              | 13.387 → 7.797               | 14.519 → 9.308                      | 35.9%               |

| Profile            | Startup resource transfer before → after |
| ------------------ | ---------------------------------------- |
| Desktop            | 2,534,589 → 1,442,663 bytes              |
| Constrained laptop | 2,534,298 → 1,442,372 bytes              |
| Phone              | 2,534,285 → 1,442,359 bytes              |

Startup JavaScript response bodies fell from **1,583,335 to 523,998 bytes**
on all three profiles: **66.9% less JavaScript**. The application entry chunk
fell from about 1,352 KB to 190 KB before compression; this entry-chunk figure
is not the total startup download.

| Profile            | First Cases before → after | First Account before → after | Return Home before → after | Repeat Cases before → after |
| ------------------ | -------------------------- | ---------------------------- | -------------------------- | --------------------------- |
| Desktop            | 0.331 → 0.882              | 0.371 → 0.844                | 0.431 → 0.205              | 0.436 → 0.323               |
| Constrained laptop | 0.466 → 1.068              | 0.231 → 0.445                | 0.643 → 0.381              | 0.475 → 0.451               |
| Phone              | 0.492 → 1.075              | 1.562 → 1.554                | 1.524 → 1.561              | 0.426 → 0.314               |

**Tradeoff:** first visits now download workspace code: 38,654 JavaScript bytes
for Cases and its dependencies, then 1,972 for Account.
First desktop/laptop visits cost roughly another 0.2–0.6 seconds.
Repeat Cases visits transfer no JavaScript, and their timing
differences should not be interpreted as significant from three runs.
Constrained-device startup saves about 5.1–5.2 seconds, supporting the chosen
route-level split without adding speculative prefetching.

The final after measurements and focused navigation checks were rerun after
integrating the main project's separation of account administration into
individual modules. Those modules remain independently lazy-loaded; no
account features were removed during conflict resolution.

## Implementation and verification

- React module-level `lazy()` declarations use Vite-supported dynamic imports.
- Sign-in, navigation, Home, and shared notification helpers remain immediate.
- The loading boundary is inside the shell and existing error boundary.
  Navigation stays usable while downloads are pending. Failed imports show the
  existing error screen; Home remains reachable and the real Reload button
  recovers after the download becomes available.
- The routing table, permission checks, route aliases, query parameters, and
  history logic are unchanged.
- All 18 measured samples completed without unexpected browser or HTTP errors.
- The focused authenticated Chromium navigation test passed: nested case links,
  tab query parameters, Back/Forward, retained route aliases, unknown routes,
  denied routes without downloading their module, server-side denial, navigation
  during a delayed download, failed-download recovery, and Home overflow checks
  at 390/768/1365 pixels.
- Startup did not fetch Cases, Case, Admin, Rules, PDF viewer, or PDF worker
  modules; repeat Cases switches fetched no JavaScript.
- Type checks, production build, formatting, screen-map consistency, and the
  41 navigation/permission/rule/training checks passed. The screen registry
  still contains 48 screens.
- Bundle-warning settings were not changed. The roughly 633 KB PDF viewer still
  triggers Vite's existing 500 KB warning and is loaded separately, not at
  startup. This task does not claim improved PDF rendering performance.

No new dependencies, permission changes, deployment, database migrations, or
live agency-data measurements were introduced. Firefox/WebKit and physical
agency devices were not tested by this comparison.

## Repeat

```sh
source scripts/replit_env.sh
npm run test:workspace-performance
```

The command builds the actual portal and runs both measurement and navigation
checks. Local raw timing/resource reports are generated under
`generated-artifacts/workspace-performance/`, which is deliberately excluded
from version control. This document retains the measured comparison.
`WORKSPACE_PERF_REPORT` selects another report file.
`WORKSPACE_PERF_PROFILES` accepts comma-separated profile names for a partial
rerun; omit it for all configured profiles, including the tablet profile added
for the stylesheet comparison below. The local HTTP test uses port 3999.

## Continuous regression check

The owner approved the following limits on December 3, 2026. They are project
budgets based on the comparison above, not government or industry requirements.
The executable values live in `test/workspace_performance_budgets.json`.

| Blocking check                                              | Maximum         |
| ----------------------------------------------------------- | --------------- |
| Sign-in and signed-in Home resource transfer, each          | 1,600,000 bytes |
| Sign-in and signed-in Home JavaScript response bodies, each | 580,000 bytes   |
| First Cases JavaScript response bodies                      | 43,000 bytes    |
| First Account JavaScript response bodies                    | 2,200 bytes     |
| Return Home and repeat Cases JavaScript requests            | Zero            |

Limits use decimal bytes and apply to **every sample**, not the median.
Startup and sign-in also reject requests for unopened Cases, case detail,
account administration, Rules, PDF viewer, and PDF worker modules, even when
the recorded transfer is zero. These checks detect unwanted downloads
separately from timing changes. First visits must contain JavaScript transfer
evidence; missing, malformed, duplicated, or incomplete measurements fail.

Readiness is **advisory**: for each profile and task, a three-run median above
125% of the documented after-change median prints `READINESS WARNING` and is
retained in the report. One slow sample does not determine the median.
Warnings do not fail merging. The owner additionally approved including the
tablet profile after the stylesheet work merged. Its advisory baseline uses
the rounded after-change medians in the stylesheet comparison below: sign-in
6,112 ms, Home 7,205 ms, first Cases 1,035 ms, first Account 1,535 ms,
return Home 1,992 ms, and repeat Cases 411 ms. The original three profiles'
approved baselines and all download limits are unchanged.
Machine scheduling, CPU performance, and browser
changes can affect time without changing downloads; three local samples do not
establish a reliable CI timing distribution. Do not raise byte budgets merely
to suppress a timing warning.

Semaphore's **Workspace performance** block runs
`npm run test:workspace-performance:ci` on its own VM job, using the pipeline's
existing machine type and Playwright-matched Chromium installation.
The production fixture build completes before measurement; all four profiles
and their three runs execute sequentially, with test concurrency one.
Other pipeline jobs run on separate agents, not alongside measurement on this
job's machine. The runner clears partial-profile overrides. The existing
browser runner removes external database connections and uses isolated
fictional records with actual password sign-in and browser passkey enrollment.
No authentication response is mocked. This remains a Chromium performance
check, not a cross-browser navigation claim.

Run the exact CI command locally with:

```sh
source scripts/replit_env.sh
npm run test:workspace-performance:ci
```

The job uploads `generated-artifacts/workspace-performance/` to **job artifacts**
on success and after ordinary failures. `current.json` contains raw resources,
all samples, browser version, selected profiles, measurement status, byte-budget
failures, readiness warnings, and medians. It is checkpointed after each
completed sample; a failed build or browser launch may leave only `run.log`.
That log preserves build output, test failures, and readiness warnings.
The runner removes previous report/log files so stale successes cannot pass.
Its 25-minute timeout leaves the normal job time limit available for failure
artifact upload; a force-stopped or canceled Semaphore job cannot guarantee
epilogue execution. On a successful test, upload failure also fails the job.
Retention follows the project's Semaphore job-artifact retention policy
(Semaphore's documented maximum is 400 days); this change does not alter
account-wide retention settings or branch-protection settings.

An oversized transfer fails the same test command used in CI. Review the
reported asset paths and compare response-body sizes before changing budgets.
For timing warnings, compare multiple isolated CI runs with the same browser
and machine type before treating a difference as a regression.

## Primary guidance

- [USWDS: How to track performance](https://designsystem.digital.gov/performance/how/)
  recommends page weight and custom interaction measurements for authenticated
  applications.
- [GOV.UK: How to test frontend performance](https://www.gov.uk/service-manual/technology/how-to-test-frontend-performance)
  recommends measuring before optimization, testing slower devices/connections,
  and quantifying the difference afterward.
- [React: lazy](https://react.dev/reference/react/lazy) documents module-level
  lazy declarations, loading boundaries, caching, and error-boundary handling.
- [Vite: build optimizations](https://vite.dev/guide/features.html#build-optimizations)
  documents dynamic-import chunking and parallel dependency loading.
- [Semaphore: jobs](https://docs.semaphore.io/using-semaphore/jobs) documents
  dedicated job environments.
- [Semaphore: pipeline epilogues](https://docs.semaphore.io/reference/pipeline-yaml#epilogue-in-task)
  documents failure handling and the cancellation/timeout limitations.
- [Semaphore: artifacts](https://docs.semaphore.io/using-semaphore/artifacts)
  documents folder uploads, job scope, and retention.

These sources do not prescribe a universal agency laptop or connection speed.

## Shared stylesheet reduction

This is a separate comparison against the unchanged application at
`1b29c014`, retaining the route-loading results above as historical evidence.
The owner approved selective USWDS compilation rather than shipping its full
precompiled bundle. The original shared CSS was **631,436 bytes**; the final
production CSS is **314,133 bytes**, a **317,303-byte (50.3%) reduction** before
compression. Production and browser-fixture builds produced byte-identical
shared CSS.

### Supported compilation and preserved behavior

- `portal/uswds-components.scss` forwards complete upstream component packages,
  including all form controls, foundations, helpers, and typography. It excludes
  unused components such as the government banner; no selector-purging tool is
  used.
- USWDS's `$output-these-utilities` setting retains the margin, vertical-margin,
  color, font-weight, and maximum-width families used by actual portal source.
  Tailwind continues to supply the other application utilities.
- `portal/uswds.scss` loads that single forwarded module graph inside the
  existing `base` layer. Loading overlapping packages separately would repeat
  shared font declarations with the installed Sass compiler. The test compares
  the declaration count with upstream USWDS to prevent that duplication.
- Vite compiles USWDS Sass separately from Tailwind's CSS entry point. The
  existing layer order, theme bridge, browser targets, Tailwind optimization
  setting, and warning thresholds are unchanged. Vite resolves the font and
  image assets using explicit USWDS settings.
- Both installed agency themes remain independently loadable; their built CSS
  files retain the same hashes. No theme, needed control, access rule, or
  application feature was removed.
- The added development dependency is Dart Sass 1.108.2 (MIT). Its optional
  watcher installation is explicitly permitted in `portal/pnpm-workspace.yaml`.
  The full portal dependency audit reported no advisories.
- USWDS compilation notices remain visible. The separately loaded 632.54 KB PDF
  viewer still produces Vite's existing 500 KB chunk warning. This change does
  not claim a PDF-loading improvement.

### Correctness checks

The final build passed:

- 23 theme/component checks, including every styled USWDS class referenced by
  portal source and every upstream state selector for the used classes,
  including print and forced-color selectors.
- Four browser checks for high-contrast radio dots, disabled controls, button
  borders, links, alerts, focus rings, print radio marks, and invalid-field
  borders in both themes.
- Real password sign-in and browser passkey enrollment through the application's
  normal endpoints, followed by full server-session verification. Authentication
  responses were not mocked or intercepted.
- Six signed-in screens in each installed theme at 390, 768, and 1365 pixels:
  Home, Cases, My account, case field investigation, living policy manual/chat,
  and jurisdiction configuration. Supervisor case access used an explicitly
  unassigned fixture case; configuration and manual checks used a separate
  administrator account. The test exercised the finder by keyboard, checked
  visible focus, searched cases, switched case tabs, and saved the other agency
  theme through its real configuration form.
- No document-level horizontal overflow in those 36 screen/width/theme
  combinations, and no unexpected browser or HTTP errors. Captured screenshots
  were inspected; capture disables animations so a closing dialog or loading
  transition is not mistaken for a settled screen. This does not change the
  timed readiness definition.
- Type checks, the production build, focused formatting/lint checks, all 41
  navigation/permission/rule/training checks, and the screen-map check. The
  screen registry still contains 48 screens. The existing generated screen maps
  were refreshed to include the already tracked hosted-demonstration
  configuration that their previous version omitted.

The owner also approved repairing the separate platform-recording helper after
the completion check found browser-only code containing TypeScript syntax.
That syntax was removed, and menu navigation now finds collapsed links by their
registered route before opening their disclosure, rather than relying on a
hidden accessible name or a label changed by a count badge. The repaired
11-chapter overview completed in 118 seconds, including asserted wheel
scrolling in both directions, without browser errors. Its formatting, lint,
and type checks passed. Other recording clips were not rerun for this repair.

### Measurement conditions and reproduction

The same desktop, constrained-laptop, and phone conditions above were retained.
The tablet profile is 768 × 1024 pixels, 1.6 Mbps, 150 ms latency, and 4× CPU
slowdown. Each profile uses three cold-cache runs per build. CPU-heavy build and
correctness checks were kept outside the accepted timing samples. Earlier
development runs affected by competing work were discarded.

The browser verifies that stylesheet encoded and decoded response-body sizes
are equal: these are actual uncompressed local-HTTP measurements, not assumed
deployment-proxy compression. The gzip size Vite prints is only a build estimate
and is not used as the observed transfer size. The final build's estimated gzip
shared-CSS size is 38.93 KB.

### Measured results

All entries below are medians of three accepted runs per build. Timings are
rounded to milliseconds, with before → after shown explicitly.

| Profile            | Sign-in ready (ms) | Authenticated Home ready (ms) | Total startup transfer (bytes) |
| ------------------ | -----------------: | ----------------------------: | -----------------------------: |
| Desktop            |      1,666 → 1,400 |                 1,836 → 1,569 |          1,442,694 → 1,125,391 |
| Constrained laptop |      7,812 → 6,135 |                 9,258 → 7,611 |          1,442,403 → 1,125,100 |
| Phone              |      7,750 → 6,120 |                 8,988 → 7,167 |          1,442,390 → 1,125,087 |
| Tablet             |      8,080 → 6,112 |                 8,811 → 7,205 |          1,442,391 → 1,125,088 |

Total startup CSS transfer, including the shared stylesheet, agency theme,
workspace styles, and response overhead, fell from **639,352 to 322,049 bytes**.
Startup JavaScript transfer stayed **526,429 bytes**. The roughly 317 KB saved
therefore did not move into JavaScript or another startup request. Total startup
transfer decreased by about **22%**; authenticated Home became usable about
**1.6–1.8 seconds earlier** on the three slowed profiles.

| Profile            | First Cases (ms) | First My account (ms) | Return Home (ms) | Repeat Cases (ms) |
| ------------------ | ---------------: | --------------------: | ---------------: | ----------------: |
| Desktop            |        870 → 881 |             847 → 833 |        190 → 197 |         318 → 471 |
| Constrained laptop |    1,092 → 1,068 |             458 → 445 |        384 → 349 |         456 → 336 |
| Phone              |    1,100 → 1,052 |         1,573 → 1,561 |    1,546 → 1,562 |         328 → 306 |
| Tablet             |    1,048 → 1,035 |         1,846 → 1,535 |    1,512 → 1,992 |         304 → 411 |

**Later navigation was not uniformly faster.** In particular, tablet return
Home took 480 ms longer and desktop repeat Cases took 153 ms longer in these
medians. The three-run samples include appreciable timing variation; this is
not evidence of a universal interaction-speed gain or a statistical
non-regression guarantee. Repeat routes remained functional and did not
download their already evaluated workspace modules again. The reliably
demonstrated benefit is a smaller first-load download, with improved cold
readiness in each measured profile.

Individual timing samples, transfer totals, profile conditions, and SHA-256
hashes for both shared stylesheets are retained in
[`WORKSPACE_STYLES_MEASUREMENTS.json`](WORKSPACE_STYLES_MEASUREMENTS.json).
Full request logs and screenshots are local supporting evidence, not required
to recover these results.

Use `npm run test:workspace-performance` to build and repeat the measurement,
signed-in responsive-theme checks, and navigation checks. To compare a retained
build without rebuilding it, use the following after sourcing
`scripts/replit_env.sh`, with external database variables removed:

```sh
QCP_BROWSER_BUILD_DIR=generated-artifacts/workspace-performance/baseline-build \
WORKSPACE_PERF_REPORT=generated-artifacts/workspace-performance/styles-before.json \
node --import tsx --test --test-name-pattern='measure startup' \
  test/workspace_performance.browser.ts
```

The retained build must be created from the unchanged source before editing;
the normal build command deliberately replaces its output. Do not run browser
suites concurrently on the shared local test port. Optional
`WORKSPACE_PERF_SCREENSHOTS` selects a local screenshot directory. Raw reports,
build copies, and screenshots stay under ignored `generated-artifacts/`;
the conclusions and per-run measurement dataset above are tracked with the
source.

Primary implementation references:

- [USWDS source compilation](https://designsystem.digital.gov/documentation/getting-started/developers/phase-two-compile/)
- [USWDS settings](https://designsystem.digital.gov/documentation/settings/)
- [Vite CSS preprocessor options](https://vite.dev/config/shared-options#css-preprocessoroptions)
- [Sass module loading](https://sass-lang.com/documentation/modules/meta/#load-css)
- [Tailwind compatibility](https://tailwindcss.com/docs/compatibility#sass-less-and-stylus)

These checks do not establish full WCAG conformance, performance on physical
agency hardware, or equivalent behavior in Firefox and WebKit.

## Authenticated PDF preview transfer

This comparison measures opening a saved letter from the signed-in Mailed
letters screen, not application startup. It retains all viewer controls, the
rendered page, and its selectable text layer. The readiness point is the visible
page canvas and text layer, followed by two animation frames.

The viewer shell is now a 3.63 KB module. React-PDF remains a separate 629.75 KB
JavaScript chunk and the PDF worker remains 1,265.41 KB; the existing Vite
500 KB warning is intentionally unchanged. Fastify serves only the public web
files with Brotli or gzip, in the same encapsulated scope as `@fastify/static`.
JSON/API responses and the authenticated PDF route remain outside compression.
The real preview PDF stayed 24,871 bytes in both builds.

The unchanged baseline came from source commit
`791ac64783c8c303d09ce0c759cff8e84f4d5717`. Both builds used
Chromium 155.0.8059.79, real local HTTP, disabled browser cache, normal password
sign-in and passkey enrollment, and the same saved letter fixture. No response
was intercepted. Each slow profile had three runs:

| Profile            | Conditions                           | Page ready before → after | Encoded preview body bytes before → after |
| ------------------ | ------------------------------------ | ------------------------: | ----------------------------------------: |
| Constrained laptop | 1365 × 900, 1.6 Mbps, 150 ms, 4× CPU |         10,960 → 4,407 ms |                       1,922,824 → 587,004 |
| Phone              | 390 × 844, 1.6 Mbps, 150 ms, 4× CPU  |         11,010 → 4,348 ms |                       1,922,824 → 587,004 |
| Tablet             | 768 × 1024, 1.6 Mbps, 150 ms, 4× CPU |         10,763 → 4,392 ms |                       1,922,824 → 587,004 |

Across the complete preview-only response bodies (dialog shell, React-PDF code,
worker, and PDF), encoded transfer fell from 1,922,824 bytes to 587,004 bytes
(**69.5% less**). The two large JavaScript assets alone fell from 1,897,953
bytes to 560,508 bytes. In the local HTTP run the browser negotiated gzip;
Brotli is also enabled for clients that request it.
Every candidate run confirmed that the PDF response remained uncompressed,
both JavaScript assets were compressed, the page canvas and readable text were
present, all six page/zoom/download/print buttons remained available, and
there were no browser or HTTP errors. These results are controlled Chromium
measurements, not field-device or cross-browser certification.

Run the authenticated comparison with:

```sh
source scripts/replit_env.sh
npm run test:pdf-preview-performance
```

The command builds the browser fixture and runs three samples on each slow
profile. Raw reports are written under the ignored
`generated-artifacts/pdf-preview-performance/` directory.

Primary implementation reference: [Fastify compression plugin v9.3.0](https://github.com/fastify/fastify-compress/blob/v9.3.0/README.md).
It supports Fastify 5, is MIT-licensed, and documents registering the compression
hook before `@fastify/static`; the application scopes that hook to public web
files rather than authenticated API or document responses.

### Short and multi-page letter coverage

Measured December 4, 2026, with Chromium 155.0.8059.79, after integrating the
repeat-preview worker-cleanup change. The same benchmark now
creates **two saved letters** through template approval, letter generation, and
print-batch creation in its isolated database:

- **Short:** the original one-page verification request, **24,871 PDF bytes**.
- **Multi-page:** a verification request with 18 numbered document-checklist
  sections and a closing marker, **four pages and 36,673 PDF bytes**.

These are fabricated English-language, text-only letters, not agency-approved
notice wording or a sample of live household correspondence. The longer letter
stays within the production template's 8,000-character body limit. Its PDF has
11,802 more bytes than the short letter; it does not represent scanned images,
attachments, very large packets, or other writing systems.

Each profile ran three short/long pairs sequentially, with a fresh browser page
and disabled HTTP cache for **every document**, not a warm second preview.
All profiles retained **1.6 Mbps download/upload, 150 ms latency, and 4× CPU
slowdown**, using the viewports below. Real password sign-in and browser passkey
enrollment established a normal server session before measurement. No request
or authentication response was intercepted. The build completed before the
measurement run; no other build or test suite ran alongside it.

First-page readiness starts immediately before clicking the saved letter's
preview button and ends after the first-page canvas is visible, the household
text can be selected using the browser's Selection API, all six toolbar buttons
are present, download and print are enabled, the correct page count is shown,
and two animation frames have elapsed. Later-page, zoom, and download actions
are **outside** the readiness timing and resource snapshot.

Times below are three-run medians, rounded to the nearest millisecond. Transfer
is for the complete preview interaction through first-page readiness and network
settling, not just the PDF. It includes the dialog module, renderer, worker, and
PDF; the full saved PDF is fetched before rendering.

| Profile            | Viewport   | Short first page | Four-page letter first page | Encoded response-body bytes, short → long | Resource transfer bytes, short → long |
| ------------------ | ---------- | ---------------: | --------------------------: | ----------------------------------------: | ------------------------------------: |
| Constrained laptop | 1365 × 900 |         4,481 ms |                    4,598 ms |                         586,898 → 598,700 |                     588,098 → 599,900 |
| Phone              | 390 × 844  |         5,042 ms |                    4,462 ms |                         586,898 → 598,700 |                     588,098 → 599,900 |
| Tablet             | 768 × 1024 |         4,594 ms |                    4,921 ms |                         586,898 → 598,700 |                     588,098 → 599,900 |

The encoded-body and transfer totals were identical across all nine samples
for each document. The extra preview body transfer exactly matches the longer
PDF's additional 11,802 bytes. The renderer and worker remain compressed, and
both authenticated PDFs remain uncompressed.

Individual readiness samples in run order, in milliseconds (one decimal place):

| Profile            | Short runs 1 / 2 / 3     | Four-page runs 1 / 2 / 3 |
| ------------------ | ------------------------ | ------------------------ |
| Constrained laptop | 4469.2 / 4508.8 / 4480.6 | 4420.6 / 5273.5 / 4598.1 |
| Phone              | 5087.9 / 4449.2 / 5042.2 | 4461.9 / 4500.2 / 4431.4 |
| Tablet             | 4514.5 / 5101.3 / 4594.1 | 4918.4 / 4921.3 / 5178.6 |

**Result:** all 18 samples completed without unexpected browser or HTTP errors.
Every sample checked first-page selectable household text, rendered every page
with nonempty text, reached the longer letter's closing marker, and verified
the next/previous boundary states and backward navigation. Both zoom controls
changed/restored canvas width. Downloads matched the saved PDF byte for byte.
All six viewer controls remained visible, with print enabled. The separate,
untimed repeat-preview check also passed: it opened the short letter followed
by the four-page letter with cache enabled, observed no second transfer of
the renderer or worker, and verified one active PDF worker while open and zero
after each close.

**Limits:** four-page first-page medians ranged from 4.46 to 4.92 seconds.
Compared with the short letter, laptop and tablet medians were 118 ms and
327 ms slower, respectively, while the phone median was 580 ms faster.
These three-run differences do not establish a statistically reliable
improvement or non-regression guarantee. They establish neither a universal
readiness limit nor performance on physical agency devices. No timing or
byte-budget limits were added or changed. Print-button availability is checked,
but the native print dialog and
physical printing are **not verified**: headless Chromium's native PDF-frame
navigation is not a reliable print test. Firefox and WebKit were not measured.

The existing `npm run test:pdf-preview-performance` command now runs all 18
timed samples and the untimed repeat-preview check by default.
`PDF_PREVIEW_PERF_PROFILES` selects comma-separated profiles
for a partial run, and `PDF_PREVIEW_PERF_REPORT` selects a report path. Each raw
report records document page counts and PDF sizes, per-document/per-profile
medians, per-run resources and viewer checks, browser version, selected
profiles, errors, and a completion flag for the selected profiles. A failed run
or missing sample cannot claim completion. Raw reports remain under ignored
`generated-artifacts/pdf-preview-performance/`; the measurements above are
retained here with the source.
