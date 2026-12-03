---
name: GitHub connector write ordering
description: Serialize cross-repository writes and inspect remote state before retrying partial failures.
---

Serialize GitHub connector writes across repositories. After a failed
multi-repository operation, read each branch, file, and pull request before
retrying.

**Why:** Concurrent branch-creation operations produced an unexpected
repository/object mismatch and only one branch was created. Sequential
operations subsequently succeeded. The underlying cause was not established;
do not attribute it conclusively to GitHub or the connector.

**How to apply:** Use one awaited repository operation at a time for remote
writes. Verify the committed content, pull-request file list, and unchanged
production branch before reporting success. Do not repeat a whole failed
write batch without checking which operations took effect.
