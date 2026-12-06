# Benefits mailroom

The mailroom starts when agency staff or an approved scan center supplies a
PDF scan and a receiving record. It does not open physical mail, determine
eligibility, or tell the applicant that an application has been filed.

## Scan-center handoff

Use an agency-issued service key with the **Scan Center Transfer** role. In the
staff portal, the **Benefits mailroom** also accepts a single PDF or a bulk
manifest. An [example manifest](../portal/public/mailroom-manifest-example.json)
shows how to list documents, ordered 1-based pages, and a separate envelope
image. Files and the manifest use the same exact names. For each receipt, record
the receiving site, the observed event and its evidence, and the postmark
separately. If an agency procedure calls for an envelope image, cite it in
`envelopePolicy` and provide the corresponding envelope pages.

1. `POST /api/mailroom/batches` with the JSON manifest. Keep the returned
   `batchId` and keep the same `deliveryId` and manifest for every retry.
2. `PUT /api/mailroom/batches/{batchId}/scans/{name}` for each named PDF,
   with JSON `contentBase64` and `scannedAt` (the offset-bearing time declared
   in the manifest). Send files separately rather than embedding them in the
   manifest. A transfer key can access acknowledgment metadata only for its
   own deliveries. It cannot read scans, review items, or case files.
3. `GET /api/mailroom/batches/{batchId}` to reconcile files and documents.
   An accepted scan can still have unassigned pages. A document marked
   **Needs correction** or **Scan rejected** is not ready for handoff.
   An acknowledged delivery is not an applicant filing acknowledgment.

An exact retry is safe. A different file must not replace an accepted
original. An authorized staff member can add a uniquely named rescan and
correct an item's page selection without re-entering receipt evidence. Do not
resend a blocked scan as a workaround; resolve the refusal or scanner outage
and use the authorized path. Whole-batch originals stay within the mailroom:
the case receives only the reviewed page selection, under the mail item's
document ID, with the original PDF and envelope evidence still traceable.

## Work the queue

- Check the urgent view, the uncertain view and your destination queue. A
  missing or unreadable urgency field stays open for prompt human screening.
  A confirmed case alone does not make an uncertain document ready to file.
- Download the original and inspect image legibility, orientation, completeness,
  sequence and metadata. Record corrections, the case match, and any reroute
  with the reasons. Confirm the type and evidence destination before handoff.
- **Read selected scan pages** uses local [Tesseract neural OCR](https://tesseract-ocr.github.io/tessdoc/Command-Line-Usage.html#available-ocr-engines-in-tesseract-5)
  on up to two pages in the selected order. English and Spanish SNAP headings
  can add a possible-urgency flag; source-backed rules explain expedited
  screening. The suggestion has the observed page and the rule citation
  when available. No full text leaves the process or is saved. No match,
  confirmed filing date, deadline, or eligibility decision comes from OCR.
  Missing headings and reader outages leave staff in control; neither clears
  an urgent flag. Changing selected pages puts the mail back into urgent
  screening and prevents closure until a person screens the replacement pages.
  The original receipt, earlier screening events, and any previously recorded
  filing timeline remain in the history and cannot clear the replacement.
- For SNAP, screen at filing independently of the match. A staff member
  confirms the controlling filing event, the designated location or applicable
  exception and the minimum signed application information. After-hours filing
  requires the agency's applicable business calendar; no calendar is inferred.
  The rule applies seven calendar days to the confirmed filing date when the
  agency identifies expedited service. A documented failed prescreen followed
  by later discovery can start the expedited delivery calculation at discovery,
  but keeps the filing date and the delay to the first completed prescreen.
  A carrier event, scan, or upload alone establishes neither filing nor late
  discovery. Mail can be marked SNAP, Medicaid or another program. Medicaid
  and other programs get no SNAP filing date or expedited timeline; their
  mail follows the queue rules and stays on manual review.
- Agency administrators can rename operational destinations and set escalation
  targets. An overdue item appears under the escalation destination without
  changing the statutory timeline. The recorded staff route and queue settings
  changes are auditable. The portlet does not send external notifications.

## Correct a scan filed to the wrong case

1. In the wrong case, open **Documents and income → Evidence Review:
   mailroom scans**. An assigned reviewer or unit supervisor can choose
   **Withdraw wrong-case scan** and record why. Staff with read-only access
   see the resulting notice. It does not identify the destination household,
   show the scan, or disclose the correction reason.
2. In the mailroom escalation queue, a supervisor who has access to the prior
   case and may upload to the destination can inspect the withdrawn page
   selection. Confirm it against the original and the correct case, then
   choose **Refile to verified case**. No file is uploaded again. The new
   case gets the same reviewed pages, receipt and screening history, but none
   of the wrong case's evidence decisions.
3. Review any case decision that used the incorrect filing. Withdrawal
   prevents new use of the scan; it does not overwrite earlier decisions,
   recalculate benefits, change a cleared finding, or recall a copy already
   downloaded. Staff action history records the withdrawal and refiling.

Pending corrections pause case-document disposal. Refiling carries forward
the retention date and any hold. If the case copy was already disposed of,
the supervisor can close the correction without refiling; the workflow does
not reconstruct a disposed record from the preserved batch.

## References and verification

- The effective-dated rules use [7 CFR 273.2(c), (g), and (i)](https://www.ecfr.gov/current/title-7/section-273.2).
- [Arizona Child Support scanning and indexing instructions](https://dcsspolicy.azdes.gov/Content/STANDARD%20WORK/DESK%20AIDS_JOB%20INST/CUST%20CARE/MailScanIndex.htm)
  and [Colorado's documented shared scanning design](https://hcpf.colorado.gov/sites/hcpf/files/Document%20Scanning.pdf)
  inform the handoff and exception handling, not universal batch or retention limits.
- [36 CFR 1236.46](https://www.ecfr.gov/current/title-36/section-1236.46)
  informs page, metadata and human image checks. It covers permanent federal
  records; it is not a state agency scan specification. Use agency-approved
  image and retention requirements for the applicable record category.
- [NIST AI RMF Core](https://airc.nist.gov/airmf-resources/airmf/5-sec-core/)
  Map 3.5, Measure 2.5/2.6, and Manage 4.1 inform the manual review and
  override history, safe fallback, and outcome measurement. There is no model
  score cutoff or automatic matching. The isolated exercises report missed
  urgent flags, wrong case attachments, elapsed time from software intake to
  staff triage, and heading detection on image-only examples. Those results do
  not establish live error rates; validate any wider NLP rules or score
  thresholds on representative agency-labeled batches before rollout.

Run `node --import tsx --test test/mailroom.test.ts test/mailroom_filing_corrections.test.ts` against an isolated
database. Run `npm run test:mailroom-ui` for the signed-in browser workflow.
With isolated local ClamAV, set `QCP_MAILROOM_TEST_APPROVED_TLS_PORT` to the
local TLS listener and use the test CA through `NODE_EXTRA_CA_CERTS` to
include the real scanner test.
For reading tests, install Tesseract 5 with `eng` and `spa` models and Poppler
(`pdftoppm`) on the server `PATH`, then set `QCP_MAILROOM_TEST_OCR=1` for both
the API and browser exercises. The development workflow includes both tools;
without them, the product reports that local reading is unavailable and
preserves the manual queue.
