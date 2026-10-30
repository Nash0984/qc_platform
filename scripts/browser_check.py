# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Real-browser check of the running app: signs in as a demo reviewer, enrols an authenticator, uses the policy chat and the case list, and saves a screenshot per step. Usage: python3 scripts/browser_check.py http://127.0.0.1:3100 docs/browser-evidence
# @module scripts/browser_check
# @remarks
# Data handled: synthetic demo users and cases only; screenshots and results.json are written to the folder named on the command line.
# Access: needs a freshly seeded demo database (the demo user enrols once), a running server, python playwright and Chromium.

import base64
import hashlib
import hmac
import json
import re
import struct
import sys
import time
from playwright.sync_api import sync_playwright

base, out = sys.argv[1], sys.argv[2]
PW = "Demo-Passphrase-2026!"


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


results = []


def step(page, name, ok=True, note=""):
    """Save a screenshot of the step and record and print its result."""
    page.screenshot(path=f"{out}/{name}.png", full_page=True)
    results.append({"step": name, "ok": ok, "note": note})
    print(("PASS " if ok else "FAIL ") + name, note)


with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 1280, "height": 900})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "console",
        lambda m: errors.append(m.text) if m.type == "error" else None,
    )
    page.goto(base)
    page.wait_for_load_state("networkidle")
    step(page, "01-login")
    page.get_by_label("Email").fill("reviewer1@demo.example")
    page.get_by_label("Password").fill(PW)
    page.get_by_role("button", name="Sign in").click()
    page.wait_for_load_state("networkidle")
    time.sleep(1)
    step(page, "02-enrol-second-step")
    page.get_by_text("Can't scan the code? Type the key instead").click()
    key = page.locator("code, .mono").first.inner_text().strip()
    page.get_by_label("6-digit code").fill(totp(key))
    page.get_by_role("button", name="Confirm code").click()
    page.wait_for_load_state("networkidle")
    time.sleep(1)
    step(page, "03-recovery-codes")
    for name in ("Continue", "I have saved", "Done"):
        btn = page.get_by_role("button", name=re.compile(name, re.I))
        if btn.count():
            btn.first.click()
            break
    page.wait_for_load_state("networkidle")
    time.sleep(1)
    step(page, "04-home")
    page.goto(base + "/#/chat")
    page.wait_for_load_state("networkidle")
    time.sleep(1)
    step(page, "05-chat-empty")
    box = page.get_by_label("Your question")
    box.fill("What is the standard deduction for a household?")
    box.press("Enter")
    page.get_by_text("Saved in the audit log").first.wait_for(timeout=20000)
    body = page.inner_text("body")
    step(
        page,
        "06-chat-answer",
        "Sources" in body or "source" in body,
        "answer with source chips",
    )
    page.get_by_role("button", name=re.compile(r"^Source 1:")).click()
    time.sleep(1)
    step(
        page,
        "07-chat-source-panel",
        page.get_by_role("dialog").count() == 1,
        "source opens beside the chat",
    )
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Used it").first.click()
    time.sleep(1)
    step(
        page,
        "08-chat-decision",
        page.get_by_role("button", name="Used it").first.get_attribute(
            "aria-pressed"
        )
        == "true",
        "decision recorded",
    )
    box.fill("What about a household of three people?")
    box.press("Enter")
    for _ in range(40):
        if page.inner_text("body").count("Saved in the audit log") >= 2:
            break
        time.sleep(0.5)
    step(
        page,
        "09-chat-follow-up",
        page.get_by_text("What about a household of three").count() == 1,
        "follow-up stays in the same conversation",
    )
    page.get_by_role("button", name="New chat").click()
    time.sleep(1)
    box.fill("zzqx flurbgnarp wibblesnort")
    box.press("Enter")
    page.get_by_text("No stored rule or source covers").wait_for(timeout=20000)
    step(
        page,
        "09b-chat-no-answer",
        True,
        "a question nothing covers says why nothing was answered",
    )
    page.get_by_role("button", name="New chat").click()
    time.sleep(1)
    page.get_by_label("About case").select_option(index=1)
    box.fill("Why is this case an error?")
    box.press("Enter")
    page.get_by_text("Saved in the audit log").first.wait_for(timeout=20000)
    step(
        page,
        "10-chat-with-case",
        "Error amount" in page.inner_text("body"),
        "case figures shown",
    )
    page.get_by_role("button", name="New chat").click()
    time.sleep(1)
    page.locator("aside li button").nth(1).click()
    time.sleep(1)
    step(
        page,
        "11-chat-reopen-thread",
        "standard deduction" in page.inner_text("body").lower(),
        "an earlier conversation reopens",
    )
    page.set_viewport_size({"width": 390, "height": 800})
    time.sleep(1)
    step(page, "12-chat-phone-width", True, "narrow screen")
    page.set_viewport_size({"width": 1280, "height": 900})
    page.goto(base + "/#/cases")
    page.wait_for_load_state("networkidle")
    time.sleep(1)
    step(page, "13-cases")
    print(page.inner_text("body")[:700])
    print("console errors:", errors[:5])
    b.close()
json.dump(results, open(f"{out}/results.json", "w"), indent=1)
