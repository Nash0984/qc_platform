# Test report

PostgreSQL 18.6; 23 of 23 tests passed; 6 seconds.

| Result | Test | Matrix requirements | Seconds |
| --- | --- | --- | --- |
| PASS | catalog every table forced rls with policies | DI-02, AZ-01 | 0.0 |
| PASS | catalog no bypass no superuser roles | DI-02, AZ-04 | 0.0 |
| PASS | catalog definer functions pin search path and nothing executable by public | AS-01, AZ-01 | 0.0 |
| PASS | catalog application role has no access to sensitive tables | DI-02, CK-03, AU-02 | 0.0 |
| PASS | hmac matches rfc4231 vectors | IA-06 | 0.0 |
| PASS | forged or edited context yields no rows | IA-06, DI-02, DI-03 | 0.0 |
| PASS | tenants cannot see or change each other | DI-02, DI-03, TM-01 | 0.0 |
| PASS | context does not survive the transaction and pooled reuse is safe | DI-03 | 0.0 |
| PASS | composite foreign keys block cross tenant references | DI-01 | 0.0 |
| PASS | applicant sees only their own case and cannot choose the subject | AZ-01, AZ-06 | 0.0 |
| PASS | partner reads only delegated unexpired cases and never writes | TM-01, AZ-01, TX-06 | 3.2 |
| PASS | audit cannot be written or changed by the application | AU-02, AU-01, AU-07 | 0.0 |
| PASS | audit chain detects edits deletions truncation and head changes | AU-02, AU-03 | 0.1 |
| PASS | audit chains stay valid under concurrent writers in many tenants | AU-02, DI-03 | 0.2 |
| PASS | reads need a permitted purpose and consent and every attempt is audited | PV-01, TX-01, AU-01 | 0.0 |
| PASS | a failed audit write returns no data | AU-03, AU-01 | 0.0 |
| PASS | key destruction needs two admins and no legal hold and is irreversible | PV-03, CK-03, TM-05 | 0.1 |
| PASS | duplicate submissions are idempotent and tenant scoped | AS-04 | 0.1 |
| PASS | only a different person can decide and only through the function | AZ-02, DT-01 | 0.0 |
| PASS | assertions expire and cannot be altered and status changes take effect | IA-04, IA-05, IA-06 | 2.2 |
| PASS | each component can do only its own job | AZ-04, CK-04, IA-06 | 0.0 |
| PASS | acting for another person is restricted and both identities are recorded | AZ-03, AU-04 | 0.0 |
| PASS | nobody can grant themselves a role | AZ-01, AZ-05 | 0.0 |
