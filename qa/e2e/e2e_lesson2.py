"""Walk lesson 2 in a real browser against a running academy server, after lesson 1 is done.
Usage: e2e_lesson2.py <base-url> <token> <shots-dir>"""
import sys
from playwright.sync_api import sync_playwright, expect

base, token, shots = sys.argv[1].rstrip("/"), sys.argv[2], sys.argv[3]
fails = []
HEAD = '''# Scout. Update 1, the way Python sees it.
company = "Tallyhaus"
headline = "Launches self-serve plan for teams under 20"
has_source = True
is_repost = False
days_ago = 2

print(headline)

# Your rule goes below this line.
'''
TRAP = HEAD + '''if has_source and not is_repost:
    print("Worth a look")
elif days_ago > 7:
    print("Skip for now")
elif not has_source and not is_repost:
    print("Needs a source")
else:
    print("Skip for now")
'''
GOOD = HEAD + '''if days_ago > 7:
    print("Skip for now")
elif has_source and not is_repost:
    print("Worth a look")
elif not has_source and not is_repost:
    print("Needs a source")
else:
    print("Skip for now")
'''

def stage(name, fn, page):
    try:
        fn(); print("PASS", name)
    except Exception as e:  # noqa: BLE001
        fails.append(name); print("FAIL", name, "->", str(e).splitlines()[0][:240])
    page.screenshot(path=f"{shots}/{name}.png")

def replace_file(page, text):
    page.locator(".file-pane:not([hidden]) .view-lines").click()
    page.keyboard.press("Meta+A")
    page.locator(".file-pane:not([hidden]) textarea").evaluate("""(input, text) => {
        const data = new DataTransfer(); data.setData('text/plain', text);
        input.dispatchEvent(new ClipboardEvent('paste', {clipboardData: data, bubbles: true, cancelable: true}));
    }""", text)

with sync_playwright() as p:
    import os
    if os.environ.get("E2E_BROWSER") == "webkit":
        b = p.webkit.launch(headless=True)
    else:
        b = p.chromium.launch(channel="chrome", headless=True, args=["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"])
    page = b.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"{base}/#/lesson/cs101-02?token={token}")

    def s1():
        expect(page.locator(".step-title")).to_have_text("Two signals, pulling apart", timeout=8000)
        expect(page.locator(".stage .ucard")).to_have_count(2)
    stage("l2-01-signals", s1, page)

    def s2():
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Your policy")
        expect(page.locator(".policy .cell")).to_have_count(4)
        expect(page.locator(".policy .who").nth(1)).to_contain_text("1 Tallyhaus · 2 Mossgrid · 3 Quillmate · 6 Ferrowave")
        assert page.locator(".fwd").is_disabled(), "Next should wait for all four boxes"
        picks = {"Has a source, A repost": "Skip for now", "Has a source, Not a repost": "Worth a look",
                 "No source, A repost": "Skip for now", "No source, Not a repost": "Needs a source"}
        for group, verdict in picks.items():
            page.get_by_role("radiogroup", name=group).get_by_role("radio", name=verdict).click()
        page.locator(".policy .age input[type=checkbox]").check()
        expect(page.locator(".policy .cell.set")).to_have_count(4)
        expect(page.locator(".fwd")).to_be_enabled()
        page.wait_for_timeout(600)
    stage("l2-02-policy", s2, page)

    def s3_6():
        for title in ("Joining signals", "Three ways out", "How old is too old?", "Order decides"):
            page.locator(".fwd").click()
            expect(page.locator(".step-title")).to_have_text(title)
            expect(page.locator(".stage .example")).to_be_visible()
    stage("l2-03-to-06-concepts", s3_6, page)

    def s8_trap():
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Your policy, in code")
        expect(page.locator(".setup.ok, .file-pane:not([hidden]) .view-lines").first).to_be_visible(timeout=8000)
        replace_file(page, TRAP)
        page.locator(".shell button.act").click()
        expect(page.locator(".term .xterm-accessibility-tree").last).to_contain_text("Worth a look", timeout=10000)
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Does Scout follow your policy?")
        page.get_by_role("button", name="Check").click()
        expect(page.locator(".check .fail")).to_contain_text("8 days old, your policy says 'Skip for now'", timeout=20000)
    stage("l2-08-precedence-trap-caught", s8_trap, page)

    def s9_fixed():
        replace_file(page, GOOD)
        page.get_by_role("button", name="Check").click()
        expect(page.locator(".check .pass")).to_be_visible(timeout=20000)
        expect(page.locator(".meter")).to_contain_text("4 of 6")
        page.wait_for_timeout(1200)
    stage("l2-09-policy-holds", s9_fixed, page)

    def s10():
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Next: one update, one record")
        expect(page.locator(".kindle")).to_be_visible(timeout=6000)
        expect(page.locator(".kindle p")).to_contain_text("practised")
        page.wait_for_timeout(1400)
    stage("l2-10-kindle", s10, page)

    print("page errors:", errors[:3] or "none")
    print("RESULT:", "all passed" if not fails else f"{len(fails)} failed: {fails}")
    b.close()
