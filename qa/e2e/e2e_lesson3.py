"""Walk lesson 3 in a real browser, after lessons 1 and 2. Usage: e2e_lesson3.py <base-url> <token> <shots-dir>"""
import sys
from playwright.sync_api import sync_playwright, expect

base, token, shots = sys.argv[1].rstrip("/"), sys.argv[2], sys.argv[3]
fails = []
GOOD = '''# Scout. Update 1, as one record.
update = {
    "company": "Tallyhaus",
    "headline": "Launches self-serve plan for teams under 20",
    "has_source": True,
    "is_repost": False,
    "days_ago": 2,
}

# Your rule goes below this line.
if update.get("days_ago", 999) > 7:
    update["verdict"] = "Skip for now"
elif update["has_source"] and not update["is_repost"]:
    update["verdict"] = "Worth a look"
elif not update["has_source"] and not update["is_repost"]:
    update["verdict"] = "Needs a source"
else:
    update["verdict"] = "Skip for now"
print(update["verdict"])
'''

def stage(name, fn, page):
    try:
        fn(); print("PASS", name)
    except Exception as e:  # noqa: BLE001
        fails.append(name); print("FAIL", name, "->", str(e).splitlines()[0][:240])
    page.screenshot(path=f"{shots}/{name}.png")

with sync_playwright() as p:
    import os
    if os.environ.get("E2E_BROWSER") == "webkit":
        b = p.webkit.launch(headless=True)
    else:
        b = p.chromium.launch(channel="chrome", headless=True, args=["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"])
    page = b.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"{base}/#/lesson/cs101-03?token={token}")

    def s1():
        expect(page.locator(".step-title")).to_have_text("Five names, one update", timeout=8000)
        expect(page.locator(".stage .ucard")).to_have_count(6)
        expect(page.locator('.stage .ucard[data-n="4"] .src')).to_contain_text("no date")
    stage("l3-01-five-names", s1, page)

    def concepts():
        for title in ("One update, one record", "Ask for a field", "A field that isn't there", "Ask politely"):
            page.locator(".fwd").click()
            expect(page.locator(".step-title")).to_have_text(title)
            expect(page.locator(".stage .example")).to_be_visible()
    stage("l3-02-to-05-concepts", concepts, page)

    def decide():
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Your call: no date")
        assert page.locator(".fwd").is_disabled(), "Next should wait for the call"
        page.get_by_role("radio", name="Too old to bother: skip it").click()
        expect(page.locator(".fwd")).to_be_enabled()
        page.wait_for_timeout(500)
    stage("l3-06-decide", decide, page)

    def write_record():
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Write into a record")
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Your Scout, as a record")
        page.locator(".file-pane:not([hidden]) .view-lines").click()
        page.keyboard.press("Meta+A")
        page.locator(".file-pane:not([hidden]) textarea").evaluate("""(input, text) => {
            const data = new DataTransfer(); data.setData('text/plain', text);
            input.dispatchEvent(new ClipboardEvent('paste', {clipboardData: data, bubbles: true, cancelable: true}));
        }""", GOOD)
        page.locator(".shell button.act").click()
        expect(page.locator(".term .xterm-accessibility-tree").last).to_contain_text("Worth a look", timeout=10000)
    stage("l3-08-reshape", write_record, page)

    def check():
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Does Scout still follow your policy?")
        page.get_by_role("button", name="Check").click()
        expect(page.locator(".check .pass")).to_be_visible(timeout=30000)
        expect(page.locator(".meter")).to_contain_text("of 6")
        page.wait_for_timeout(1200)
    stage("l3-09-check", check, page)

    def end():
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Next: the whole inbox")
        expect(page.locator(".kindle")).to_be_visible(timeout=6000)
    stage("l3-10-kindle", end, page)

    print("page errors:", errors[:3] or "none")
    print("RESULT:", "all passed" if not fails else f"{len(fails)} failed: {fails}")
    b.close()
