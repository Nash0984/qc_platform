---
name: SonarQube Cloud US region
description: The active QC Platform Sonar project and scanner setting for its US region.
---

The QC Platform project is in SonarQube Cloud's US region at `https://sonarqube.us/organizations/nash0984/projects`, with project key `Nash0984_qc_platform`. Check `sonarqube.us` for current analyses, issues, and Quality Gate status.

SonarSource documents `sonar.region=us` for supported scanners targeting SonarQube Cloud's US region. The standard default project file is `sonar-project.properties`; `.sonarcloud.properties` is custom and is read only if the scan command or IDE explicitly selects it. Scanner support and version matter, so identify the actual launcher before editing project configuration. Do not assume that adding `sonar.host.url` to the custom file will change where scans run.

**Why:** The user corrected the target host, the live analysis matched current `main`, and official SonarSource documentation distinguishes the US region setting from the default Cloud endpoint.

**How to apply:** Check the scanner and version used by the IDE or CI job, then set the documented US region property in a configuration source that scanner actually loads.
