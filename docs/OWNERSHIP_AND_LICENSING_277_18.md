---
description: 'States what 7 CFR 277.18 says about federal funding, software ownership and security reviews, and how the platform stands against the commercial software test.'
---

# Ownership, license and the commercial software position

{% hint style="info" %}
This page is not legal advice. It states facts and sources for the product owner and counsel. Counsel still reads 7 CFR 277.18 before anything here goes into a contract or a jurisdiction's advance planning document. The page answers requirements S-16, S-17 and S-18.
{% endhint %}

## Sources and dates

- **7 CFR 277.18.** We read the full text on [eCFR](https://www.ecfr.gov/current/title-7/subtitle-B/chapter-II/subchapter-C/part-277/section-277.18) on October 23, 2026. The source line at the end of the section reads "79 FR 12, Jan. 2, 2014, as amended at 81 FR 66499, Sept. 28, 2016". eCFR is not the official legal edition of the CFR.
- **CISA 2026 Minimum Elements for a Software Bill of Materials.** Published July 29, 2026. It updates and replaces the 2021 list from the National Telecommunications and Information Administration (NTIA). We read it at [cisa.gov](https://www.cisa.gov/resources-tools/resources/2026-minimum-elements-software-bill-materials-sbom) on October 23, 2026.

The Food and Nutrition Administration (FNA, formerly the Food and Nutrition Service, FNS) approves these projects. The regulation still says "FNS", so this page does too when it cites the regulation.

## What the rule says

7 CFR 277.18 sets the conditions that a jurisdiction's agency must meet to claim federal financial participation (FFP) for information systems that run SNAP.

| Paragraph     | What it says                                                                                                                                                                                                                                                                                                                                                                                                                               | Why it matters here                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| (c)(1)        | The agency must get written FNS approval to receive FFP when a project to enhance or replace its system costs $6 million or more in federal and agency funds. The same holds for a competitive acquisition of $6 million or more. For a non-competitive acquisition from a non-governmental source, it holds above $1 million. Paragraph (c)(1)(iv) adds any acquisition for an electronic benefit transfer (EBT) system, at any cost.     | Below these amounts, the approval step does not apply, except for EBT work.                                         |
| (c)(2)(ii)(C) | Contract amendments that cumulatively exceed 20 percent of the base contract cost need FNS approval.                                                                                                                                                                                                                                                                                                                                       | A growing contract can cross the line later.                                                                        |
| (b)           | Commercial off-the-shelf (COTS) means proprietary software that is ready-made and available for sale to the general public at established catalog or market prices. The vendor must not be positioned as the sole implementer or integrator.                                                                                                                                                                                               | These are the three tests the product must meet to count as COTS.                                                   |
| (l)(1)(i)     | The jurisdiction must put a clause in all procurement instruments. The clause gives it all ownership rights in software, modifications and documentation designed, developed or installed with FFP under this section.                                                                                                                                                                                                                     | It applies to custom work built for a jurisdiction.                                                                 |
| (l)(1)(ii)    | FNS keeps a royalty-free, nonexclusive and irrevocable license to reproduce, publish or use that software, and to let others use it for federal government purposes.                                                                                                                                                                                                                                                                       | It comes with every jurisdiction-owned item.                                                                        |
| (l)(1)(iii)   | COTS vendor packages are not subject to (l)(1)(i) and (l)(1)(ii). FFP is not available for development costs of proprietary application software built specifically for SNAP.                                                                                                                                                                                                                                                              | The product must be configurable commercial software and not a SNAP-only build.                                     |
| (m)(2)        | The agency must run a security program with a security plan. The plan covers eight areas: (A) physical security, (B) equipment security, (C) software and data security, (D) telecommunications security, (E) personnel security, (F) contingency plans, (G) emergency preparedness and (H) a designated Agency IS Security Manager. Paragraph (m)(2)(iii) adds periodic risk analyses, and a new one after any significant system change. | The [NIST control map](NIST_800_53_MAP.md) and the security review package give the jurisdiction evidence for this. |
| (m)(3)        | The agency must review the security of its systems every two years. At a minimum, the review covers physical and data security, operating procedures and personnel practices. The agency keeps the reports and supporting documents for federal review on request.                                                                                                                                                                         | `GET /api/ops/security-review` builds the review package.                                                           |

## Whether the rule applies

The rule applies to a jurisdiction that claims FFP for the system. A jurisdiction that pays for the product from its own funds is outside it.

Graham O'Neill, the product owner, decided on October 19, 2026 to ask each jurisdiction once, at contract time. The questions are which funds pay and what the total project cost is. The product supports both answers.

```mermaid
flowchart TD
  A[Does the jurisdiction claim FFP?] -->|No| B[7 CFR 277.18 does not apply]
  A -->|Yes| C{Cost over the lines in paragraph c1, or EBT work?}
  C -->|Yes| D[Written FNS approval needed before the contract]
  C -->|No| E[No prior approval step]
  D --> F{Is the product COTS?}
  E --> F
  F -->|Yes| G[Ownership clauses do not apply to the product]
  F -->|No| H[Jurisdiction owns the software built for it. FNS holds a license]
```

## The product's position

The aim is to sell the product as configurable commercial software, so that paragraph (l)(1)(iii) removes the ownership and license clauses for the product itself. The clauses then apply only to work built for one jurisdiction.

| COTS test                                                   | Today                                                                                                                                                          | What would make it true                                                                                                                              |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ready-made                                                  | Yes. One code base serves every jurisdiction. Each jurisdiction adds a settings folder under `settings/agencies` with a `deployment.json` and a `policy.json`. | Keep jurisdiction differences in settings and not in forks.                                                                                          |
| Available to the general public at catalog or market prices | No. There is no published price list. The product is not sold to the public.                                                                                   | Publish a price schedule that applies to any buyer. Offer it to non-government buyers, or state that it is open to any buyer.                        |
| Vendor is not the sole implementer or integrator            | Not yet. The vendor is the only party that has installed it.                                                                                                   | Write down the install and configuration steps so a jurisdiction or another integrator can do them. Name at least one other party able to implement. |

{% hint style="warning" %}
Open question for Graham: the code cannot show prices or who has installed the product. Confirm the "Today" column for the second and third tests.
{% endhint %}

Until the second and third tests are met, a reviewer could say the product is not COTS. The jurisdiction would then own any software developed for it under the contract, and FNS would hold its license. Counsel should settle this risk.

## Who owns what

| Item                                                                                                                      | Owner                                 | Basis                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------- |
| Case data, findings, letters and every export the jurisdiction makes                                                      | The jurisdiction                      | Clause A below. The product holds the data for the jurisdiction.                            |
| Jurisdiction configuration: the settings files, the rule records the jurisdiction enters, and language and letter wording | The jurisdiction                      | Clause B. The jurisdiction can export and keep it.                                          |
| The product code, documentation and generic rules library                                                                 | The vendor                            | Clause C, licensed to the jurisdiction.                                                     |
| Software developed only for one jurisdiction under the contract                                                           | The jurisdiction, with an FNS license | Clause D, when FFP pays for it. Keep this work separate from the product so it stays small. |
| Third party and open source components                                                                                    | Their own licenses                    | Listed in the package files. No software bill of materials is committed yet (see action 5). |

## Contract template clauses (draft for counsel)

A. Data. The jurisdiction owns all case data and records entered or generated for it. The vendor may use them only to provide the service. At the end of the contract, the vendor returns them in an open format. It deletes its copies on the jurisdiction's written request.

B. Configuration. The jurisdiction owns the configuration it creates. This includes its settings files, rule entries, letter wording and reports.

C. Product license. The vendor keeps ownership of the product. The jurisdiction receives a non-exclusive license to use it for as long as the contract runs. This includes use by its contractors for the jurisdiction's SNAP work.

D. Developed software. Software, modifications and documentation designed, developed or installed with federal funds under this contract, apart from the product, belong to the jurisdiction. The jurisdiction and the vendor acknowledge that FNS keeps a royalty-free, nonexclusive and irrevocable license to reproduce, publish or otherwise use that software, and to authorize others to use it for federal government purposes (7 CFR 277.18(l)(1)).

E. Commercial software representation. The vendor represents that the product is ready-made and offered to the general public at published prices. It also represents that the vendor is not the sole party able to implement or integrate it. This clause is true only after the actions below are done.

F. Security support. The vendor provides the evidence the jurisdiction needs for its biennial security review under 7 CFR 277.18(m). This includes operating records, the control map, scan and test reports, and incident records. The vendor provides them within a set time of a request.

G. Continuity. The vendor keeps a copy of the source code in escrow. The escrow agent releases it to the jurisdiction if the vendor ends service.

## Actions before a contract goes out

{% stepper %}
{% step %}
Counsel reads 7 CFR 277.18 and this page. Counsel decides whether the product meets the COTS definition.
{% endstep %}
{% step %}
Publish a price schedule that is open to any buyer.
{% endstep %}
{% step %}
Write the install and configuration guide. Name an implementer other than the vendor.
{% endstep %}
{% step %}
Ask each jurisdiction three questions. Which funds pay for the product? How does its total project cost compare with the $6 million and $1 million lines? Is any of the work EBT work?
{% endstep %}
{% step %}
Commit a software bill of materials in CycloneDX or SPDX format. It should meet the CISA 2026 Minimum Elements, so that clause C can list third party licenses. Executive Order 14028 section 4 deals with software supply chain security in federal procurement. It reaches a jurisdiction only through its contract.
{% endstep %}
{% endstepper %}

{% hint style="warning" %}
Open question for Graham: we did not recheck Executive Order 14028 section 4 on October 23, 2026. Counsel should confirm its current text before action 5 goes into a contract.
{% endhint %}
