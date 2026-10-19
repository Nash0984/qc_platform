# QC supervisor duties (configuration, with sources)

Per Graham: duties are a configuration choice made later per state; this is the starting set with the public source for each. Edit `settings/*.json` `roles.qc_supervisor` to change.

| Duty                                                                                                                                   | Permission                                                                | Source                                       |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------- |
| Assign cases to reviewers                                                                                                              | `case:assign`                                                             | NYC HRA QC Case Review Supervisor posting    |
| Review and correct subordinate work with follow-up documentation                                                                       | `case:read:unit`, `case:return`, `case:amend:unit`                        | NYC HRA posting                              |
| Verify workbooks complete; budget computations, collateral clearances, system matches follow FNS guidance                              | clearance checklist (HG-3)                                                | NYC HRA posting                              |
| Second-party review of error and non-error cases, then clear for statistical processing (FNS-380 items 23 Supervisor, 24 Date Cleared) | `case:clear`                                                              | QC Policy Memo 16-02; SNAP-QCS 380 schema    |
| Coach and train reviewers, without incentives to undercount                                                                            | `coaching:read:unit` (workload and rework only, no reviewer error counts) | Minnesota QC Lead Worker posting; Memo 16-02 |
| Respond to agency disputes on their unit's cases                                                                                       | `dispute:respond`                                                         | Handbook 310 (dispute process)               |

Constraints enforced: cannot clear own review (SOD-1); amendments limited to the narrative fields and recorded; clearance needs recent MFA.

Open question for Graham: which duties does your target state add (e.g. QC-lead worker tier, sampling oversight, federal re-review liaison)? Supply a job description and I will add it as a configured role.
