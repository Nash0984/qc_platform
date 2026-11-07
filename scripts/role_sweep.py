# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Real-browser sweep by role: signs in as each demo role, opens every menu page that role sees and, where the role can read cases, every tab of one case, and reports each request that failed (status 400 or higher) with its address. A 403 is correct when the role lacks the permission, so each line is a lead: a screen that offers something the role cannot use is a defect. Usage: python3 scripts/role_sweep.py http://127.0.0.1:3000 [email ...]
# @module scripts/role_sweep
# @remarks
# Data handled: synthetic demo users and cases only; prints failed request addresses and statuses, no case data.
# Access: needs a freshly seeded training database (each demo user registers a passkey once, on Chromium's virtual authenticator), a running server, python playwright and Chromium.

import re
import sys
import time
from playwright.sync_api import TimeoutError as PlaywrightTimeout
from playwright.sync_api import sync_playwright

base = sys.argv[1]
PW = "Demo-Passphrase-2026!"
ROLES = sys.argv[2:] or [
    "supervisor",
    "reviewer1",
    "reviewer2",
    "director",
    "policy",
    "county",
    "fns",
    "admin",
    "securitymgr",
    "auditor",
    "trainer",
    "ieesupervisor",
    "ieeworker",
    "callcenter",
    "qacontractor",
    "qavendor",
]


# Chromium's virtual authenticator (WebAuthn domain of the Chrome DevTools Protocol) stands in for a person's passkey: every staff role registers one at first sign-in unless the agency lists it in auth.mfa.appCodeRoles (server/config.ts), which is empty by default.
VIRTUAL_PASSKEY = {
    "protocol": "ctap2",
    "transport": "internal",
    "hasResidentKey": True,
    "hasUserVerification": True,
    "isUserVerified": True,
    "automaticPresenceSimulation": True,
}


bad = []
pages = 0
with sync_playwright() as p:
    b = p.chromium.launch()
    for role in ROLES:
        page = b.new_context(viewport={"width": 1280, "height": 900}).new_page()
        cdp = page.context.new_cdp_session(page)
        cdp.send("WebAuthn.enable")
        cdp.send(
            "WebAuthn.addVirtualAuthenticator", {"options": VIRTUAL_PASSKEY}
        )
        where = ["sign-in"]
        page.on(
            "response",
            lambda r, w=where, ro=role: (
                bad.append(
                    (ro, w[0], r.status, r.url.split("?")[0].replace(base, ""))
                )
                if r.status >= 400
                and "/api/" in r.url
                and "/api/auth/me" not in r.url
                else None
            ),
        )
        page.goto(base)
        page.wait_for_load_state("networkidle")
        page.get_by_label("Email").fill(f"{role}@demo.example")
        page.get_by_label("Password").fill(PW)
        page.get_by_role("button", name="Sign in").click()
        page.wait_for_load_state("networkidle")
        time.sleep(1)
        page.get_by_role(
            "button", name="Register a passkey or security key"
        ).click()
        page.wait_for_load_state("networkidle")
        time.sleep(1)
        for n in ("Continue", "I have saved", "Done"):
            bt = page.get_by_role("button", name=re.compile(n, re.I))
            if bt.count():
                bt.first.click()
                break
        page.wait_for_load_state("networkidle")
        time.sleep(1)
        links = page.eval_on_selector_all(
            "nav[aria-label=Main] a[href^='#/']",
            "els=>[...new Set(els.map(e=>e.getAttribute('href')))]",
        )
        for h in links:
            where[0] = h
            page.goto(base + "/" + h)
            pages += 1
            try:
                page.wait_for_load_state("networkidle")
            except PlaywrightTimeout:
                # A page with a live update stream (the case board) never goes network-idle; it has loaded by the time this waits out, so the sweep moves on.
                pass
            time.sleep(0.6)
        if "#/cases" in links:
            where[0] = "#/cases"
            page.goto(base + "/#/cases")
            page.wait_for_load_state("networkidle")
            time.sleep(1)
            card = page.get_by_text(re.compile(r" household")).first
            if card.count():
                card.click()
                page.wait_for_load_state("networkidle")
                time.sleep(1)
                for tab in page.get_by_role("tab").all():
                    where[0] = "case tab " + tab.inner_text().strip()
                    tab.click()
                    pages += 1
                    time.sleep(0.8)
        page.context.close()
print(
    f"{len(ROLES)} roles, {pages} page or tab visits, {len(bad)} failed requests"
)
for r in sorted(set(bad)):
    print("FAIL", *r)
sys.exit(1 if bad else 0)
