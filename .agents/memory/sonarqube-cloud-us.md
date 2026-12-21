---
name: SonarQube Cloud US region
description: The active QC Platform Sonar project and scanner setting for its US region.
---

The QC Platform project is in SonarQube Cloud's US region at `https://sonarqube.us/organizations/nash0984/projects`, with project key `Nash0984_qc_platform`. Check `sonarqube.us` for current analyses, issues, and Quality Gate status.

The root `sonar-project.properties` now records the project key, organization, exclusions, and `sonar.region=us`. SonarSource documents this region property for supported scanners targeting SonarQube Cloud's US region. Scanner support and version still matter, so confirm the actual launcher before assuming this setting controls an IDE's scan.

**Why:** The user corrected the target host, the live analysis matched current `main`, and official SonarSource documentation distinguishes the US region setting from the default Cloud endpoint.

**How to apply:** Use the standard root project file for scanner configuration. If an IDE or CI job supplies its own server or region setting, check that setting as well.
