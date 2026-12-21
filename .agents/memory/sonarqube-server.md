---
name: SonarQube server
description: The active QC Platform Sonar project and the server to use for gate checks.
---

The active QC Platform Sonar project is on `https://sonarqube.us/organizations/nash0984/projects`, with project key `Nash0984_qc_platform`. Check `sonarqube.us` when reporting current analyses, issues, or Quality Gate status.

**Why:** The user corrected the target server, and an analysis on that server matched the current `main` commit and returned the live Quality Gate.

**How to apply:** Do not treat `.sonarcloud.properties` or older handoff notes that name `sonarcloud.io` as proof of the active analysis host. Inspect how analyses are launched before changing repository configuration.
