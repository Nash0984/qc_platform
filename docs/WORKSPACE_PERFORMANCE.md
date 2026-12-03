# Workspace loading performance

Measured on December 3, 2026, using production Vite builds and Chromium
155.0.8059.79. These are controlled browser comparisons, not physical agency
device measurements, government certification, field INP, or Lighthouse TTI.

## Method

The owner approved these profiles:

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

The local application server sends these assets without compression. A
deployment proxy may compress them, changing absolute transfer times. Browser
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
rerun; omit it for all three profiles. The local HTTP test uses port 3999.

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

These sources do not prescribe a universal agency laptop or connection speed.
