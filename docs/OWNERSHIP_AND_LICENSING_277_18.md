# Ownership, licence and the commercial software position (S-16, S-17, S-18)

Status: draft for the product owner and counsel. This is not legal advice. The regulation text below was read from the current eCFR on 2026-10-15 through a summarizing fetch, so counsel must read 7 CFR 277.18 itself before anything here goes into a contract or a State's advance planning document.

## What the rule says

7 CFR 277.18 sets the conditions a State must meet to claim federal financial participation (FFP) for information systems that administer SNAP.

| Paragraph   | What it says                                                                                                                                                                                                                                                                         | Why it matters here                                                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| (c)(1)      | FNS approval is needed when a State plans an enhance or replace project with total costs of $6 million or more in federal and State funds, for a competitive acquisition of $6 million or more, and for a non-competitive acquisition from a nongovernmental source above $1 million | Below these amounts the prior approval step does not apply. The ownership clause in (l) still applies to anything built with FFP under this section |
| (b)         | Commercial off-the-shelf (COTS) means proprietary software products that are ready-made, available for sale to the general public at established catalog or market prices, and where the vendor is not positioned as the sole implementer or integrator                              | The three tests the product has to meet to be treated as COTS                                                                                       |
| (l)(1)(i)   | The State must have all ownership rights in software, modifications and documentation designed, developed or installed with FFP under this section                                                                                                                                   | Applies to custom work done for a State                                                                                                             |
| (l)(1)(ii)  | FNS keeps a royalty-free, nonexclusive and irrevocable licence to reproduce, publish or use the software, and to let others use it for federal purposes                                                                                                                              | Comes with every State-owned item                                                                                                                   |
| (l)(1)(iii) | Proprietary vendor packages that meet the COTS definition are not subject to (l)(1)(i) and (ii). FFP is not available for development costs of proprietary application software developed specifically for SNAP                                                                      | Why the product must be a configurable commercial product and not a SNAP-only build                                                                 |
| (m)(2)      | The State must run a comprehensive security program, including a security plan covering physical, software and data, and personnel security and contingency plans                                                                                                                    | S-19 and S-9 give the State evidence for this                                                                                                       |
| (m)(3)      | The State must review security every two years and keep the reports for federal inspection                                                                                                                                                                                           | The security review package (`/api/ops/security-review`)                                                                                            |

## Whether the rule applies (asked per jurisdiction)

The rule applies to a jurisdiction that claims federal financial participation (FFP) for the system. A jurisdiction that pays for the product from its own funds only is outside it. Graham O'Neill, product owner, decided on 2026-10-19 to ask each jurisdiction once, at contract time, which funds pay and what the total project cost is. The product supports both answers, so this no longer blocks S-16 (ownership and licence), S-17 (Federal approval of purchases) or S-18 (ownership under a cost-shared contract).

## The product's position

The aim is to sell the product as configurable commercial software, so that (l)(1)(iii) removes the ownership and licence clauses for the product itself, and applies them only to work built for one State.

| COTS test                                                   | Today                                                                     | What would make it true                                                                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Ready-made                                                  | Yes. One code base serves every State; a State is two configuration files | Keep State differences in configuration and not in forks                                                                                 |
| Available to the general public at catalog or market prices | No. There is no published price list, and it is not sold to the public    | Publish a price schedule that applies to any buyer, and offer it to non-government buyers or state that it is open to any buyer          |
| Vendor not the sole implementer or integrator               | Not yet. The vendor is the only party that has installed it               | Document the install and configuration steps so a State or another integrator can do it; name at least one other party able to implement |

Until the second and third tests are met, a reviewer could say the product is not COTS. In that case the State would own any software developed for it under the contract, and FNS would hold its licence. This is the risk to settle with counsel.

## Who owns what

| Item                                                                                                  | Owner                       | Basis                                                                                        |
| ----------------------------------------------------------------------------------------------------- | --------------------------- | -------------------------------------------------------------------------------------------- |
| Case data, findings, letters and every export the State makes                                         | The State                   | Contract clause (A) below. The product holds it for the State                                |
| State configuration (the two State files, rule records the State enters, language and letter wording) | The State                   | Clause (B). The State can export and keep it                                                 |
| The product code, documentation and generic rules library                                             | The vendor                  | Clause (C), licensed to the State                                                            |
| Software developed only for one State under the contract                                              | The State, with FNS licence | Clause (D), when FFP pays for it. Keep this work separate from the product so it stays small |
| Third party and open source components                                                                | Their own licences          | Listed in package files; no software bill of materials yet                                   |

## Contract template clauses (draft for counsel)

A. Data. The State owns all case data and records entered or generated for it. The vendor may use them only to provide the service. At the end of the contract the vendor returns them in an open format and deletes its copies on the State's written request.

B. Configuration. The State owns the configuration it creates, including its State files, rule entries, letter wording and reports.

C. Product licence. The vendor keeps ownership of the product. The State receives a non-exclusive licence to use it for as long as the contract runs, including use by its contractors for the State's SNAP work.

D. Developed software. Software, modifications and documentation designed, developed or installed with federal funds under this contract, apart from the product, belong to the State. The State and the vendor acknowledge that FNS keeps a royalty-free, nonexclusive and irrevocable licence to reproduce, publish or otherwise use that software and to authorize others to use it for federal government purposes (7 CFR 277.18(l)(1)).

E. Commercial software representation. The vendor represents that the product is ready-made, offered to the general public at published prices, and that the vendor is not the sole party able to implement or integrate it. This clause is true only after the actions in the table above are done.

F. Security support. The vendor will provide the evidence the State needs for its biennial security review under 7 CFR 277.18(m), including operating records, the control map, scan and test reports, and incident records, within a set time of a request.

G. Continuity. The vendor will keep a copy of the source code in escrow, released to the State if the vendor ends service.

## Actions before a contract goes out

1. Counsel reads 7 CFR 277.18 and this note, and decides whether the product meets the COTS definition.
2. Publish a price schedule open to any buyer.
3. Write the install and configuration guide, and name an implementer other than the vendor.
4. Ask each State which funds pay for it, and its total project cost against the $6 million and $1 million lines.
5. Add a software bill of materials, so clause C lists third party licences.
