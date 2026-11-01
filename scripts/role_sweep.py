# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Real-browser sweep by role: signs in as each demo role, opens every menu page that role sees and, where the role can read cases, every tab of one case, and reports each request that failed (status 400 or higher) with its address. A 403 is correct when the role lacks the permission, so each line is a lead: a screen that offers something the role cannot use is a defect. Usage: python3 scripts/role_sweep.py http://127.0.0.1:3000 [email ...]
# @module scripts/role_sweep
# @remarks
# Data handled: synthetic demo users and cases only; prints failed request addresses and statuses, no case data.
# Access: needs a freshly seeded training database (each demo user enrols once), a running server, python playwright and Chromium.

import base64
import hashlib
import hmac
import re
import struct
import sys
import time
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


def totp(secret):
    """Return the current 6-digit TOTP code for a base32 secret."""
    s = secret.replace(" ", "").upper()
    s += "=" * (-len(s) % 8)
    h = hmac.new(
        base64.b32decode(s),
        struct.pack(">Q", int(time.time()) // 30),
        hashlib.sha1,
    ).digest()
    o = h[-1] & 15
    return f"{(struct.unpack('>I', h[o : o + 4])[0] & 0x7FFFFFFF) % 10**6:06d}"


bad = []
pages = 0
with sync_playwright() as p:
    b = p.chromium.launch()
    for role in ROLES:
        page = b.new_context(viewport={"width": 1280, "height": 900}).new_page()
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
        page.get_by_text("Can't scan the code? Type the key instead").click()
        key = page.locator("code, .mono").first.inner_text().strip()
        page.get_by_label("6-digit code").fill(totp(key))
        page.get_by_role("button", name="Confirm code").click()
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
            except Exception:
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
