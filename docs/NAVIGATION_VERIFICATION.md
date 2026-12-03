# Navigation coverage and verification

## Connected entry paths

| Capability                      | Authorized entry and return path                                                                                                             | Evidence                                                                         |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Registered workspace pages      | Role menu, More groups, Home work areas, global finder; owner workspace remains distinct                                                     | Page/menu/work-area tests and all-configured-human-role browser admission matrix |
| Nested workspaces               | Global finder opens named tabs and sections; shell identifies the nested location                                                            | Nested-destination tests, role browser checks, owner phone/tablet checks         |
| Staff source inventory          | Rules and sources → Coverage and gaps → Staff source inventory; finder opens and focuses it directly                                         | Role browser checks                                                              |
| Policy documents                | Rules and sources → Policy documents → register → separate authorized applicability review → linked proposed rule change                     | Policy-document browser workflow and rule-change service tests                   |
| Team training progress          | Training → My team for team-progress readers or managers; assignment remains manager-only                                                    | Training service and role browser checks                                         |
| Renewal review                  | Eligibility system → Renewal review; searchable nested destination                                                                           | Renewal-review browser check                                                     |
| Manual and chat                 | Living policy manual, searchable published manual sections, local tabs and return links                                                      | Manual and role browser checks                                                   |
| Cases, including closed records | Finder searches the authorized case list; Cases provides the complete authorized queue; failures are distinguished from no matches           | Finder browser check                                                             |
| Case work context               | Cases → case → browser Back/Forward or Back to all cases; stage, office and view use history state, while free-text search remains in memory | Finder browser check                                                             |
| Account and help                | Account utility and finder; help drawer remains contextual                                                                                   | Role and owner browser checks                                                    |
| Public glossary                 | Public pathname, sign-in entry link, staff footer/finder, and return link; staff source inventory remains private                            | Public-glossary and role browser checks                                          |
| Retained route aliases          | Resolve to their registered destination before redirect, preserving nested query context                                                     | Route-alias and role browser checks                                              |

The generated `SITE_MAP.json` and `SITE_MAP.md` describe registered screens,
authorized nested destinations, public entry points, and role configurations.
They are an inventory, not proof by themselves that every business operation
has completed.

## Verification scope

- Type checking, production build, focused route/menu/work-area/permission tests,
  and site-map consistency checks.
- A Chromium matrix signs in with passwords and passkeys through the application,
  opens every registered screen for each configured human role, checks forbidden
  destinations, and exercises selected local navigation and visible controls.
- Owner-only browser checks cover registered screens and phone/tablet navigation,
  nested location labels, responsive overflow, and navigation contrast.
- Dedicated browser journeys cover policy-document registration and independent
  review, full authorized case discovery and failure feedback, case-return
  context, manual navigation, public glossary, renewal review, and source coverage.
- Application preview is restarted and its unauthenticated entry is visually
  checked. Authenticated behavior is checked in isolated browser fixtures, not by
  bypassing sign-in in the preview.

## Boundaries

- Screen-admission coverage is not an assertion that every action in every
  workspace has been exhaustively exercised for every role.
- These browser checks use Chromium. Firefox and WebKit are not claimed.
- Free-text case searches survive in-app case navigation only. Reload clears
  them; names and identifiers are not written to URLs or browser history state.
- Technical backend APIs do not automatically become menu items. Human-facing
  policy-document work is connected; existing contextual capabilities such as
  case computation, regional record requests, and error-pattern training remain
  in their owning workspaces.
- No production publication or connected-service mutation is part of this work.

## Recorded result

- **Navigation delivery grade: A−.** Registered-page admission passed across all
  16 configured human roles and all 48 registered screens, with no failures in
  the matrix's 1,235 recorded observations. That number includes checks and
  non-interactive-role exclusions, not 1,235 distinct business capabilities.
- The 41 focused navigation, authorization, training, and rule-change checks
  passed; the case-search memory isolation and cleanup check also passed.
- All seven dedicated connected-journey browser checks passed in their final
  runs. Renewal review required correcting its test's sign-in configuration and
  replacing a stale source-check date assertion with the actual installed rule
  metadata; no eligibility rules were changed.
- Type checking, production build, map consistency, and whitespace checks passed.
  The restarted preview's entry and application chunk matched the built files.
- No known unresolved defect remains in the changed navigation journeys.
  Firefox/WebKit coverage and production-sized performance measurements remain
  outside the evidence claimed here. The build still reports large JavaScript
  chunks; successful navigation is not a performance certification.
