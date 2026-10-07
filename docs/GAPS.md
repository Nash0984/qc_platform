# Gaps and unverified items

## Needs a primary source from Graham
- Real SNAP-QCS field list (findings fields beyond what the public schema shows), date formats, code lists
- Appendix A thresholds FY2023-26 ($58 for FY26 is secondary-sourced only), COLA/benefit tables, deduction tables
- FNS-380 Section A detail, FNS-380-1 items, FNS-245
- QC memos after 22-02; confirm FNS-388/810/811 names
- Target state's IES extract fields, role titles, sampling plan
- Labelled historical QC outcomes (for any real model)

## Not built
Comparison II, document management, sampling, notifications, field-level FNS-380-1 coverage, SAML test, accessibility audit, production deployment, penetration test.

## Known issues
- SPA tested in Chromium for login/MFA/nav of all 9 roles and the case file screen; supervisor step-up clearance, director transmittal and passkey flows are covered by API tests but not yet driven through the browser.
- Clearance amendments applied server-side but lack a dedicated test.

## Security housekeeping
Two Drive screenshots show Replit Secrets values: rotate those secrets and delete the screenshots. Any database later is a new, separate Neon project; the existing one is untouched.
