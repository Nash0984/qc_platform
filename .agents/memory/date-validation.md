---
name: Safe date validation
description: Prevent malformed optional date inputs from throwing during validation.
---

Validate user-supplied dates without throwing: check that the parsed timestamp is finite before calling `toISOString()`. Omit blank optional dates at the form boundary and reject malformed nonblank dates on the server.

**Why:** A Zod refinement can run after an earlier syntax check fails. An unguarded ISO conversion can turn invalid input into a server error instead of a normal validation response.

**How to apply:** Use a non-throwing refinement for user-supplied date strings, even when an earlier regular expression checks the format.
