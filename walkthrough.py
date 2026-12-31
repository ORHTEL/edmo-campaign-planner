"""Run the sample event in two isolated browser sessions against a running demo."""

import os
from playwright.sync_api import expect, sync_playwright


def review(page, url):
    page.set_default_timeout(15000)
    page.goto(url, timeout=90000)
    expect(page.locator("#cost")).to_have_text("$22.22")
    if page.locator("#calendar").is_visible():
        page.get_by_role("button", name="Next month").click()
        page.locator(".days button:not(.outside)").nth(6).click()
        expect(page.locator("#eventTime")).to_contain_text("Feb 7")
        page.locator("#clearBrief").click()
        expect(page.locator("#cost")).to_have_text("—")
        page.locator("#clearBrief").click()
        expect(page.locator("#eventTime")).to_contain_text("Jan 14")
    page.locator("form [type=submit]").click()
    expect(page.locator("#forecast")).to_have_text("184 / 180")
    linkedin = page.get_by_role("checkbox", name="LinkedIn")
    linkedin.uncheck()
    expect(page.locator("#forecast")).to_have_text("168 / 180")
    linkedin.check()
    page.locator("#approve").click()

    page.locator("#headline").fill("Guaranteed admission")
    page.locator("#save").click()
    expect(page.locator("#issues")).to_contain_text("Remove the promise")
    expect(page.locator("#accept")).to_be_disabled()
    page.get_by_text("Regenerate").click()
    for step in range(7):
        if step == 6:
            page.locator("#consent").uncheck()
            page.locator("#save").click()
            expect(page.locator("#issues")).to_contain_text("Include the email")
            expect(page.locator("#accept")).to_be_disabled()
            page.locator("#consent").check()
            page.locator("#save").click()
        page.locator("#accept").click()
        expect(page.locator("#count")).to_have_text(f"{step+1} of 7 approved")

    page.locator("#launch").click()
    expect(page.locator("#dialog-body")).to_contain_text("$4,000")
    page.locator("#cancel").click()
    expect(page.locator("#launch")).to_be_enabled()
    page.locator("#launch").click()
    page.locator("#confirm").click()
    expect(page.locator(".result")).to_contain_text("Simulated launch complete")
    page.locator("#history").click()
    expect(page.locator(".log")).to_contain_text("Simulated launch")
    page.locator("#close").click()
    page.reload()
    expect(page.locator("section details")).to_have_count(7)
    page.locator("#role").select_option("advisor")
    expect(page.locator("main")).to_contain_text("limited to Marketing")
    assert page.request.get(url.rstrip("/") + "/api").status == 403


if __name__ == "__main__":
    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        for width in (1280, 390):
            page = browser.new_page(viewport={"width": width, "height": 900})
            review(page, os.getenv("DEMO_URL", "http://localhost:5050"))
            print(f"Passed at {width}px")
            page.close()
        browser.close()
