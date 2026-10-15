# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Real-browser check of the running app: signs in as a demo reviewer, enrols an authenticator, uses the policy chat and the case list, and saves a screenshot per step. Usage: python3 scripts/browser-check.py http://127.0.0.1:3100 docs/browser-evidence
# @module scripts/browser-check
# @remarks
# Data handled: synthetic demo users and cases only; screenshots and results.json are written to the folder named on the command line.
# Access: needs a freshly seeded demo database (the demo user enrols once), a running server, python playwright and Chromium.

import sys, re, hmac, hashlib, struct, time, base64, json
from playwright.sync_api import sync_playwright
base, out = sys.argv[1], sys.argv[2]
PW = "Demo-Passphrase-2026!"
def totp(secret):
    s = secret.replace(" ", "").upper(); s += "=" * (-len(s) % 8)
    h = hmac.new(base64.b32decode(s), struct.pack(">Q", int(time.time()) // 30), hashlib.sha1).digest()
    o = h[-1] & 15
    return f"{(struct.unpack('>I', h[o:o+4])[0] & 0x7fffffff) % 10**6:06d}"
results = []
def step(page, name, ok=True, note=""):
    page.screenshot(path=f"{out}/{name}.png", full_page=True)
    results.append({"step": name, "ok": ok, "note": note}); print(("PASS " if ok else "FAIL ") + name, note)
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 1280, "height": 900}); page = ctx.new_page()
    errors = []; page.on("pageerror", lambda e: errors.append(str(e))); page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(base); page.wait_for_load_state("networkidle"); step(page, "01-login")
    page.get_by_label("Email").fill("reviewer1@demo.example"); page.get_by_label("Password").fill(PW)
    page.get_by_role("button", name="Sign in").click(); page.wait_for_load_state("networkidle"); time.sleep(1)
    step(page, "02-enrol-second-step")
    page.get_by_text("Can't scan the code? Type the key instead").click()
    key = page.locator("code, .mono").first.inner_text().strip()
    page.get_by_label("6-digit code").fill(totp(key)); page.get_by_role("button", name="Confirm code").click()
    page.wait_for_load_state("networkidle"); time.sleep(1); step(page, "03-recovery-codes")
    for name in ("Continue", "I have saved", "Done"):
        btn = page.get_by_role("button", name=re.compile(name, re.I))
        if btn.count(): btn.first.click(); break
    page.wait_for_load_state("networkidle"); time.sleep(1); step(page, "04-home")
    page.goto(base + "/#/chat"); page.wait_for_load_state("networkidle"); time.sleep(1); step(page, "05-chat-empty")
    page.get_by_label("Your question").fill("What is the standard deduction for a household?")
    page.get_by_role("button", name="Ask").click(); page.get_by_text("Recorded in the audit chain").wait_for(timeout=15000)
    body = page.inner_text("body"); step(page, "06-chat-answer", "Sources" in body, "sources panel shown")
    page.get_by_label("Your question").fill("zzqx flurbgnarp wibblesnort"); page.get_by_role("button", name="Ask").click(); time.sleep(2)
    step(page, "07-chat-no-answer", "nothing was answered" in page.inner_text("body"), "says why nothing was answered")
    page.goto(base + "/#/cases"); page.wait_for_load_state("networkidle"); time.sleep(1); step(page, "08-cases")
    print(page.inner_text("body")[:700]); print("console errors:", errors[:5])
    b.close()
json.dump(results, open(f"{out}/results.json", "w"), indent=1)