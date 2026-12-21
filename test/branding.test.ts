// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that the State's name, logo, web address, email sender, legal footer and vendor credit come from the deployment file: bad values are refused, the vendor shows only when the State keeps it, and the public config never carries the email sender.
 * @module branding.test
 * @see X-21.2
 * @remarks
 * Data handled: invented brand values; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AgencyConfigSchema,
  loadStateConfig,
  validateInvariants,
} from "../server/config.js";
import { apiEnv } from "./support.js";
import type { AgencyConfig } from "../server/config.js";

const brand = loadStateConfig().brand;
const BrandOnly = AgencyConfigSchema.shape.brand;

test("brand values are checked: logo must be a same-site path, web address plain https, sender an email", () => {
  assert.equal(
    BrandOnly.safeParse({ ...brand, logoUrl: "/brand/logo.svg" }).success,
    true,
  );
  assert.equal(
    BrandOnly.safeParse({
      ...brand,
      logoUrl: "https://cdn.example.com/logo.svg",
    }).success,
    false,
  );
  assert.equal(
    BrandOnly.safeParse({ ...brand, webAddress: "http://state.example.gov" })
      .success,
    false,
  );
  assert.equal(
    BrandOnly.safeParse({ ...brand, webAddress: "https://state.example.gov" })
      .success,
    true,
  );
  assert.equal(
    BrandOnly.safeParse({ ...brand, emailSender: "not an email" }).success,
    false,
  );
  assert.equal(
    BrandOnly.safeParse({ ...brand, emailSender: "qc@state.example.gov" })
      .success,
    true,
  );
});

test("keeping the vendor credit needs the vendor name", () => {
  const base = loadStateConfig();
  assert.ok(
    validateInvariants({
      ...base,
      brand: { ...base.brand, showVendor: true },
    }).some((e) => e.includes("vendorName")),
  );
  assert.deepEqual(
    validateInvariants({
      ...base,
      brand: {
        ...base.brand,
        showVendor: true,
        vendorName: "Example Vendor LLC",
      },
    }).filter((e) => /vendor/i.test(e)),
    [],
  );
});

test("the public config carries the brand without the email sender", async () => {
  const e = await apiEnv((c: AgencyConfig) => {
    c.brand = {
      ...c.brand,
      emailSender: "qc@state.example.gov",
      legalFooter: "Example footer",
      webAddress: "https://state.example.gov",
    };
  });
  const pub = (await e.call({}, "GET", "/api/config/public")).json;
  assert.equal(pub.brand.legalFooter, "Example footer");
  assert.equal(pub.brand.webAddress, "https://state.example.gov");
  assert.equal("emailSender" in pub.brand, false);
  // Screens count dates in the agency's time zone, so the public settings carry it.
  assert.equal(pub.agencyTimeZone, e.cfg.accountManagement.workHours.timeZone);
});

test("help, accessibility and privacy settings are checked and reach the public config", async () => {
  assert.equal(
    BrandOnly.safeParse({ ...brand, helpEmail: "nope" }).success,
    false,
  );
  assert.equal(
    BrandOnly.safeParse({ ...brand, privacyUrl: "http://x.gov" }).success,
    false,
  );
  assert.equal(
    BrandOnly.safeParse({
      ...brand,
      helpPhone: "555-0100",
      helpEmail: "h@state.example.gov",
      accessibilityUrl: "https://state.example.gov/a11y",
    }).success,
    true,
  );
  const e = await apiEnv((c: AgencyConfig) => {
    c.brand = {
      ...c.brand,
      helpPhone: "555-0100",
      languageAccessNotice: "Interpreters are free.",
    };
  });
  const pub = (await e.call({}, "GET", "/api/config/public")).json;
  assert.equal(pub.brand.helpPhone, "555-0100");
  assert.equal(pub.brand.languageAccessNotice, "Interpreters are free.");
});
