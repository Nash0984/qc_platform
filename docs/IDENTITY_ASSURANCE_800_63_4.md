---
description: 'Draft choice of identity, authentication and federation assurance levels per role under NIST SP 800-63-4, for the owner to approve.'
---

# Identity assurance levels (NIST SP 800-63-4)

{% hint style="warning" %}
This page is a draft for the owner to approve. Nobody has signed it. It proposes a level for each role. It was written on December 18, 2026 from `docs/AUTH_DESIGN.md` and `docs/ROLE_MODEL.md`. The level names come from [NIST SP 800-63-4](https://csrc.nist.gov/pubs/sp/800/63/4/final), final in July 2025. The section numbers and time limits in the volumes were not re-read for this draft. Check them before the owner signs.
{% endhint %}

{% hint style="info" %}
This page records a design choice. It is not legal advice. Each agency sets its own required levels. A state deployment is not automatically a federal system.
{% endhint %}

## The three levels

NIST SP 800-63-4 sets three separate levels.

| Level                                | What it asks                                         | Who is responsible here                                                          |
| ------------------------------------ | ---------------------------------------------------- | -------------------------------------------------------------------------------- |
| Identity assurance level (IAL)       | How well a real person was proven to be who they say | The agency. The platform does not check identity documents.                      |
| Authentication assurance level (AAL) | How strong the sign-in is each time                  | The platform and the agency's identity provider.                                 |
| Federation assurance level (FAL)     | How well the identity provider's answer is protected | The platform and the agency's identity provider, through OpenID Connect or SAML. |

## What the platform does today

- Staff sign in through the agency's identity provider. The platform creates no staff passwords (`docs/AUTH_DESIGN.md`).
- Every human needs a second sign-in step before any case data opens. The default is a passkey or security key (WebAuthn, AAL2). A synced passkey counts at AAL2.
- An agency sign-in can replace the passkey. The provider must be OpenID Connect with `trustIdpMfa` true. The ID token must say `acr` is `phr` or `phrh`. SAML never replaces the passkey.
- Authenticator app codes work only for roles listed in `auth.mfa.appCodeRoles`. The default list is empty.
- Sensitive decisions need a fresh second step within `auth.mfa.stepUpMinutes` (5 minutes by default).
- Sessions end after 15 idle minutes or 8 hours, and when a role changes.
- The platform does not claim AAL3.

## Proposed levels by role

| Roles                                                                                    | IAL asked of the agency | AAL                                    | FAL                                           |
| ---------------------------------------------------------------------------------------- | ----------------------- | -------------------------------------- | --------------------------------------------- |
| `qc_reviewer`, `qc_supervisor`, `qc_director`, `policy_staff`, `trainer`, `fna_reviewer` | IAL2                    | AAL2, phishing resistant               | FAL2 through OpenID Connect                   |
| `iee_supervisor`, `iee_worker`, `county_staff`, `call_center_staff`                      | IAL2                    | AAL2, phishing resistant               | FAL2 through OpenID Connect                   |
| `system_admin`, `security_manager`, `security_auditor`, `software_owner`                 | IAL2                    | AAL2, phishing resistant, with step-up | FAL2 through OpenID Connect                   |
| `qa_contractor`, `qa_vendor`                                                             | IAL2                    | AAL2, phishing resistant               | FAL2 through OpenID Connect                   |
| Break-glass administrator                                                                | IAL2                    | Password and passkey, two approvers    | None. Signs in locally, only while turned on. |
| `scan_center_transfer`, `service_adapter`                                                | Not a person            | Service credentials (not 800-63)       | Not applicable                                |

## Decisions the owner must make

1. **IAL2 or IAL1.** IAL2 asks the agency to prove each staff member's identity to a stronger standard. Agencies that already vet staff for state systems may meet IAL2 already. Confirm per agency. The phishing-resistant rule in 800-63B-4 section 2.2.2 covers federal agency staff, contractors and partners. It is an AAL rule, and it does not decide the IAL.
2. **AAL3 for the admin roles.** AAL3 asks for a hardware key that cannot be copied. The platform does not offer AAL3 today. Choose: stay at AAL2 with step-up, or build AAL3 for `system_admin`, `security_manager` and `software_owner`.
3. **FAL2 claim.** The OpenID Connect flow uses a signed ID token fetched from the provider's token endpoint. Whether that meets FAL2 depends on the provider's setup. Do not write FAL2 into a contract until the provider settings are checked.
4. **SAML sign-in.** SAML never replaces the passkey today. Choose: leave it, or map SAML authentication context values the way the OpenID Connect `acr` mapping works.
5. **Synced passkeys.** AAL2 allows them. An agency that wants device-bound keys must set that on its provider.

## Not built

- AAL3.
- A written record of each agency's own IAL decision.
- Device trust and risk-based sign-in (listed in `docs/AUTH_DESIGN.md`).

## Sources

- [NIST SP 800-63-4, Digital Identity Guidelines](https://csrc.nist.gov/pubs/sp/800/63/4/final). NIST pages give July 31 and August 1, 2025 as the release date.
- `docs/AUTH_DESIGN.md`, `docs/ROLE_MODEL.md`, `docs/AUTH0.md`.
