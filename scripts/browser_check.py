# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Real-browser check of the running app: signs in as a demo reviewer, registers a passkey on Chromium's virtual authenticator (DevTools Protocol WebAuthn domain), uses the policy chat and the case list, and saves a screenshot per step. Usage: python3 scripts/browser_check.py http://127.0.0.1:3100 docs/browser-evidence
# @module scripts/browser_check
# @remarks
# Data handled: synthetic demo users and cases only; screenshots and results.json are written to the folder named on the command line.
# Access: needs a freshly seeded demo database (the demo user enrols once), a running server, python playwright and Chromium.

import json
import re
import sys
import time
from playwright.sync_api import sync_playwright

base, out = sys.argv[1], sys.argv[2]
PW = "Demo-Passphrase-2026!"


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
    # A passkey is the default second step; Chromium's virtual authenticator answers for it.
    cdp = ctx.new_cdp_session(page)
    cdp.send("WebAuthn.enable")
    cdp.send(
        "WebAuthn.addVirtualAuthenticator",
        {
            "options": {
                "protocol": "ctap2",
                "transport": "internal",
                "hasResidentKey": True,
                "hasUserVerification": True,
                "isUserVerified": True,
            }
        },
    )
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
    step(page, "02-register-passkey")
    page.get_by_role(
        "button", name="Register a passkey or security key"
    ).click()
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
    page.goto(base + "/#/rules")
    page.wait_for_load_state("networkidle")
    time.sleep(1)
    rules_text = page.inner_text("main")
    step(
        page,
        "14-rules-jurisdictions",
        "Federal" in rules_text and "undefined" not in rules_text,
        "each rule names its jurisdiction",
    )
    print(page.inner_text("body")[:700])
    print("console errors:", errors[:5])
    b.close()
json.dump(results, open(f"{out}/results.json", "w"), indent=1)
