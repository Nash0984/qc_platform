// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reference data recovered from the earlier system: a document-type to category map, the written name of each document type, an exemption-to-document requirement map, and the electronic verification sources. Every row is a candidate for review, never approved law, and no source starts live.
 * @module domain/documents/reference
 * @see 7 CFR 273; 7 CFR 273.2(f)(4); 42 CFR 435.945; 42 CFR 435.948; 45 CFR 303.3; 42 USC 653; 42 USC 8623; IRS Rev. Proc. 2005-40; IRS Pub. 1075 section 4.2; settings/sources
 * @remarks
 * Data handled: none - reference data only; no personal data.
 * Access: none - static data.
 */
export const CATEGORY: Record<string, string> = {
  PAYSTUB: 'INCOME_VERIFICATION',
  W2: 'INCOME_VERIFICATION',
  TAX_RETURN: 'TAX_DOCUMENT',
  SSA_AWARD_LETTER: 'INCOME_VERIFICATION',
  UNEMPLOYMENT_STATEMENT: 'INCOME_VERIFICATION',
  SELF_EMPLOYMENT_LEDGER: 'INCOME_VERIFICATION',
  BANK_STATEMENT: 'RESOURCE_VERIFICATION',
  UTILITY_BILL: 'UTILITY_EXPENSE',
  RENT_RECEIPT: 'RESIDENCE',
  LEASE_AGREEMENT: 'RESIDENCE',
  MORTGAGE_STATEMENT: 'RESIDENCE',
  PROPERTY_TAX: 'RESIDENCE',
  MEDICAL_BILL: 'MEDICAL_EXPENSE',
  PRESCRIPTION_RECEIPT: 'MEDICAL_EXPENSE',
  DAYCARE_INVOICE: 'DEPENDENT_CARE',
  SCHOOL_TUITION: 'DEPENDENT_CARE',
  DRIVERS_LICENSE: 'IDENTITY',
  STATE_ID: 'IDENTITY',
  BIRTH_CERTIFICATE: 'IDENTITY',
  SOCIAL_SECURITY_CARD: 'IDENTITY',
  PASSPORT: 'IDENTITY',
  SNAP_NOTICE: 'PROGRAM_CORRESPONDENCE',
  MEDICAID_CARD: 'PROGRAM_CORRESPONDENCE',
  SSI_NOTICE: 'PROGRAM_CORRESPONDENCE',
  HANDWRITTEN_STATEMENT: 'OTHER',
  GREEN_CARD: 'IDENTITY',
  EAD: 'IDENTITY',
  I94_ARRIVAL: 'IDENTITY',
  TRIBAL_ENROLLMENT: 'IDENTITY',
  DD214: 'IDENTITY',
  VA_AWARD_LETTER: 'INCOME_VERIFICATION',
  FORM_1099_G: 'TAX_DOCUMENT',
  SSA_1099: 'TAX_DOCUMENT',
  IRS_TAX_TRANSCRIPT: 'TAX_DOCUMENT',
  CHILD_SUPPORT_ORDER: 'PROGRAM_CORRESPONDENCE',
  SECTION_8_LETTER: 'RESIDENCE',
  SCHEDULE_C: 'TAX_DOCUMENT',
  SCHEDULE_SE: 'TAX_DOCUMENT',
  HOUSING_AUTHORITY_LETTER: 'RESIDENCE',
  PROPERTY_DEED: 'RESIDENCE',
  WATER_ACCOUNT_STATEMENT: 'UTILITY_EXPENSE',
  CITY_WAGE_TAX_RETURN: 'TAX_DOCUMENT',
  FORM_1099_NEC: 'TAX_DOCUMENT',
  FORM_1099_MISC: 'TAX_DOCUMENT',
  FORM_1099_INT: 'TAX_DOCUMENT',
  FORM_1099_DIV: 'TAX_DOCUMENT',
  // work-exemption evidence
  DOCTOR_LETTER: 'DISABILITY_DOCUMENTATION',
  DISABILITY_DETERMINATION: 'DISABILITY_DOCUMENTATION',
  SSA_AWARD: 'DISABILITY_DOCUMENTATION',
  MEDICAL_VERIFICATION: 'DISABILITY_DOCUMENTATION',
  CARETAKER_STATEMENT: 'WORK_EXEMPTION',
  CUSTODY_DOCUMENT: 'WORK_EXEMPTION',
  ENROLLMENT_VERIFICATION: 'WORK_EXEMPTION',
  SCHOOL_SCHEDULE: 'WORK_EXEMPTION',
  EMPLOYER_STATEMENT: 'WORK_EXEMPTION',
  TRAINING_ENROLLMENT: 'TRAINING_PROGRAM',
  ATTENDANCE_RECORD: 'TRAINING_PROGRAM',
  VOLUNTEER_LOG: 'VOLUNTEER_SERVICE',
  ORGANIZATION_LETTER: 'VOLUNTEER_SERVICE',
  OTHER: 'OTHER',
};
/** The words a person reads for each document kind: plain names, with the form number where staff and households know the form by it. Every kind in CATEGORY has one. */
export const DOC_TYPE_LABEL: Record<string, string> = {
  PAYSTUB: 'Pay stub',
  W2: 'W-2 wage statement',
  TAX_RETURN: 'Tax return',
  SSA_AWARD_LETTER: 'Social Security award letter',
  UNEMPLOYMENT_STATEMENT: 'Unemployment benefit statement',
  SELF_EMPLOYMENT_LEDGER: 'Self-employment ledger',
  BANK_STATEMENT: 'Bank statement',
  UTILITY_BILL: 'Utility bill',
  RENT_RECEIPT: 'Rent receipt',
  LEASE_AGREEMENT: 'Lease',
  MORTGAGE_STATEMENT: 'Mortgage statement',
  PROPERTY_TAX: 'Property tax bill',
  MEDICAL_BILL: 'Medical bill',
  PRESCRIPTION_RECEIPT: 'Prescription receipt',
  DAYCARE_INVOICE: 'Child care invoice',
  SCHOOL_TUITION: 'School tuition bill',
  DRIVERS_LICENSE: "Driver's license",
  STATE_ID: 'State ID card',
  BIRTH_CERTIFICATE: 'Birth certificate',
  SOCIAL_SECURITY_CARD: 'Social Security card',
  PASSPORT: 'Passport',
  SNAP_NOTICE: 'SNAP notice',
  MEDICAID_CARD: 'Medicaid card',
  SSI_NOTICE: 'SSI notice',
  HANDWRITTEN_STATEMENT: 'Handwritten statement',
  GREEN_CARD: 'Permanent resident card (green card)',
  EAD: 'Employment authorization document',
  I94_ARRIVAL: 'I-94 arrival record',
  TRIBAL_ENROLLMENT: 'Tribal enrollment card',
  DD214: 'Military discharge paper (DD-214)',
  VA_AWARD_LETTER: 'Veterans Affairs award letter',
  FORM_1099_G: 'Form 1099-G (government payments)',
  SSA_1099: 'Social Security benefit statement (SSA-1099)',
  IRS_TAX_TRANSCRIPT: 'IRS tax transcript',
  CHILD_SUPPORT_ORDER: 'Child support order',
  SECTION_8_LETTER: 'Section 8 housing letter',
  SCHEDULE_C: 'Schedule C (business profit or loss)',
  SCHEDULE_SE: 'Schedule SE (self-employment tax)',
  HOUSING_AUTHORITY_LETTER: 'Housing authority letter',
  PROPERTY_DEED: 'Property deed',
  WATER_ACCOUNT_STATEMENT: 'Water bill',
  CITY_WAGE_TAX_RETURN: 'City wage tax return',
  FORM_1099_NEC: 'Form 1099-NEC (nonemployee pay)',
  FORM_1099_MISC: 'Form 1099-MISC (other income)',
  FORM_1099_INT: 'Form 1099-INT (interest)',
  FORM_1099_DIV: 'Form 1099-DIV (dividends)',
  DOCTOR_LETTER: "Doctor's letter",
  DISABILITY_DETERMINATION: 'Disability determination',
  SSA_AWARD: 'Social Security disability award',
  MEDICAL_VERIFICATION: 'Medical verification form',
  CARETAKER_STATEMENT: 'Caretaker statement',
  CUSTODY_DOCUMENT: 'Custody document',
  ENROLLMENT_VERIFICATION: 'School or training enrollment verification',
  SCHOOL_SCHEDULE: 'School schedule',
  EMPLOYER_STATEMENT: 'Employer statement',
  TRAINING_ENROLLMENT: 'Training program enrollment',
  ATTENDANCE_RECORD: 'Attendance record',
  VOLUNTEER_LOG: 'Volunteer log',
  ORGANIZATION_LETTER: 'Letter from an organization',
  OTHER: 'Other',
};
export const DOC_TYPES = Object.keys(CATEGORY);

export interface RequirementSeed {
  code: string;
  kind: 'exemption' | 'income';
  title: string;
  plain: string;
  types: string[];
  maxAgeDays: number | null;
  note?: string;
}
/** The exemption-to-document map, as recovered. Ages and thresholds in the titles (for example "under 6") are NOT checked against 7 CFR 273 and must be before approval. */
export const REQUIREMENT_SEEDS: RequirementSeed[] = [
  {
    code: 'EXEMPT.DIS',
    kind: 'exemption',
    title: 'Physical or mental disability',
    plain:
      'A letter from a doctor, a disability decision, or a Social Security award letter.',
    types: ['DOCTOR_LETTER', 'DISABILITY_DETERMINATION', 'SSA_AWARD'],
    maxAgeDays: null,
  },
  {
    code: 'EXEMPT.PRE',
    kind: 'exemption',
    title: 'Pregnant',
    plain: 'A medical statement or a letter from a doctor.',
    types: ['MEDICAL_VERIFICATION', 'DOCTOR_LETTER'],
    maxAgeDays: null,
  },
  {
    code: 'EXEMPT.CAR',
    kind: 'exemption',
    title: 'Caring for an incapacitated household member',
    plain:
      'A medical statement about the person being cared for, or a statement from the caregiver.',
    types: ['MEDICAL_VERIFICATION', 'CARETAKER_STATEMENT'],
    maxAgeDays: null,
  },
  {
    code: 'EXEMPT.CHI',
    kind: 'exemption',
    title: 'Caring for a child (age limit unchecked)',
    plain: 'A birth certificate or a custody document for the child.',
    types: ['BIRTH_CERTIFICATE', 'CUSTODY_DOCUMENT'],
    maxAgeDays: null,
    note: 'Recovered label said "under 6". That matches neither the earlier nor the current dependent-child age in the work rules; check 7 CFR 273.24 in settings/sources before approving.',
  },
  {
    code: 'EXEMPT.STU',
    kind: 'exemption',
    title: 'Student enrolled at least half time',
    plain: 'A school letter confirming enrollment, or the class schedule.',
    types: ['ENROLLMENT_VERIFICATION', 'SCHOOL_SCHEDULE'],
    maxAgeDays: 120,
  },
  {
    code: 'EXEMPT.WRK',
    kind: 'exemption',
    title: 'Working at least 20 hours a week',
    plain: 'Recent pay stubs or a statement from the employer.',
    types: ['PAYSTUB', 'EMPLOYER_STATEMENT'],
    maxAgeDays: 60,
  },
  {
    code: 'EXEMPT.TRN',
    kind: 'exemption',
    title: 'In an approved training program',
    plain: 'A training enrollment letter or an attendance record.',
    types: ['TRAINING_ENROLLMENT', 'ATTENDANCE_RECORD'],
    maxAgeDays: 120,
  },
  {
    code: 'EXEMPT.VOL',
    kind: 'exemption',
    title: 'Volunteering at least 20 hours a week',
    plain: 'A volunteer hours log or a letter from the organization.',
    types: ['VOLUNTEER_LOG', 'ORGANIZATION_LETTER'],
    maxAgeDays: 60,
  },
];

export interface SourceSeed {
  id: string;
  name: string;
  basis: string;
  degradation: string;
  activation: string;
}
/** The electronic verification sources, as recovered. None starts live. */
export const SOURCE_SEEDS: SourceSeed[] = [
  {
    id: 'federal_data_hub',
    name: 'CMS Federal Data Services Hub',
    basis: '42 CFR 435.945',
    degradation:
      'Income is not checked electronically; the case goes to a person for manual verification.',
    activation:
      'Obtain access through CMS, then record a governed readiness decision.',
  },
  {
    id: 'state_wage_database',
    name: 'State wage database and new-hire registry',
    basis: '7 CFR 273.2(f)(4)',
    degradation:
      'Wages are not checked electronically; fall back to SSA records or reported income, and send unmatched cases to a person.',
    activation:
      'Get credentials from the state workforce agency, then record a governed readiness decision.',
  },
  {
    id: 'ssi_verification',
    name: 'SSA State Verification and Exchange System',
    basis: '42 CFR 435.948',
    degradation:
      'SSI and SSDI income is not checked electronically; use the prior reported amount and send the case to a person.',
    activation:
      'Execute a Computer Matching Agreement with SSA, then record a governed readiness decision.',
  },
  {
    id: 'tax_data',
    name: 'IRS Income Verification Express Service',
    basis: 'IRS Rev. Proc. 2005-40; IRS Pub. 1075 section 4.2',
    degradation:
      'Tax transcript income is unavailable; fall back to the other sources, then to the reported amount.',
    activation:
      'Enroll with IRS e-Services and pass the Pub. 1075 safeguard review.',
  },
  {
    id: 'child_support_registry',
    name: 'Child support registry (OCSE / FPLS)',
    basis: '45 CFR 303.3; 42 USC 653',
    degradation:
      'Child support income is not checked electronically; material cases go to a person.',
    activation: 'Request access through OCSE via the state IV-D agency.',
  },
  {
    id: 'utility_company_data',
    name: 'Utility company data (LIHEAP)',
    basis: '42 USC 8623; 42 USC 8624(b)(12)',
    degradation:
      'Energy burden cannot be checked electronically; all such cases go to manual review.',
    activation:
      'Sign a data-sharing agreement with the state utility commission or the utilities.',
  },
];
