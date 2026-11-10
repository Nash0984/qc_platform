---
name: Document scanner approval
description: Scanner and data-boundary decisions for household and medical documents.
---

The owner says local ClamAV is not critical to a synthetic preview. The preview
may start without a scanner, but its document service must refuse to save every
upload until scanning is configured. Before any real household or medical data
is used, production needs an agency-approved scanner endpoint over trusted TLS
and successful clean-file, EICAR, and outage tests. The current adapter speaks
the ClamAV protocol; use another scanner only with a verified adapter. Do not
send sensitive documents to public scanning APIs.

**Why:** The owner relaxed the local preview requirement, not the production
data-safety gate. Sensitive documents must stay in the agency-controlled
boundary, and public scanning APIs could disclose their contents.

**How to apply:** Keep previews synthetic-only and uploads fail-closed when no
scanner is configured. Require an agency-managed TLS scanner and documented
verification before real-data use.
