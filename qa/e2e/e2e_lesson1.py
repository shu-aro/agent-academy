"""Walk lesson 1 in a real browser against a running academy server, the way he would.

Usage: e2e_lesson1.py <base-url> <token> <shots-dir>
The server must run with a throwaway HOME (setup writes ~/builds/scout there) and a fake `claude` first on PATH.
Prints PASS/FAIL per stage and saves a screenshot of each stage.
"""
import sys, time
from playwright.sync_api import sync_playwright, expect

base, token, shots = sys.argv[1].rstrip("/"), sys.argv[2], sys.argv[3]
fails = []

def server(page, path):
    return page.evaluate("""async (path) => {
        const r = await fetch(path, {headers: {"X-Academy-Token": localStorage.getItem("academy-token") || ""}});
        return r.json();
    }""", path)

def stage(name, fn, page):
    try:
        fn()
        print("PASS", name)
    except Exception as e:  # noqa: BLE001
        fails.append(name)
        print("FAIL", name, "->", str(e).splitlines()[0][:220])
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
    page.goto(f"{base}/#/lesson/cs101-01?token={token}")

    def s1():
        expect(page.locator(".step-title")).to_have_text("Six updates just landed", timeout=8000)
        expect(page.locator(".stage .ucard")).to_have_count(6)
        assert "token" not in page.url, "token left in the address bar"
    stage("01-six-updates", s1, page)

    def s2():
        page.keyboard.press("ArrowRight")
        expect(page.locator(".step-title")).to_have_text("Your call")
        assert page.locator(".fwd").is_disabled(), "Next should wait for picks"
        pick = lambda n, label: page.locator(f'.stage .ucard[data-n="{n}"] .pick button', has_text=label).click()
        for n in (2, 3, 4):  # fast, including a pick and an unpick
            pick(n, "Worth a look")
        pick(4, "Skip")
        expect(page.locator('.stage .ucard.yes')).to_have_count(2)
        page.wait_for_timeout(800)
        picks = server(page, "/api/lessons/cs101-01/state")["answers"].get("gut_picks")
        assert picks == [2, 3], f"server kept {picks}, expected [2, 3]"
        expect(page.locator(".fwd")).to_be_enabled()
    stage("02-your-call", s2, page)

    def s3():
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Why?")
        page.locator("textarea.write").fill("They're worth a look because they raised money or they're hiring, and it isn't a rumour.")
        page.locator(".step-title").click()
    stage("03-why", s3, page)

    def s4():
        page.locator(".fwd").click()
        page.wait_for_timeout(500)
        page.screenshot(path=f"{shots}/04-morph-midflight.png")
        expect(page.locator(".step-title")).to_have_text("That sentence is a program")
        expect(page.locator(".stage .example")).to_contain_text('company = "Tallyhaus"')
        page.wait_for_timeout(2200)
    stage("04-program", s4, page)

    def s5():
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Run it")
        page.get_by_role("button", name="Set up my Scout folder").click()
        expect(page.locator(".setup.ok")).to_contain_text("is ready", timeout=8000)
        expect(page.locator(".file-pane:not([hidden]) .view-lines")).to_contain_text("print(headline)", timeout=8000)
        page.locator(".shell button.act").click()
        expect(page.locator(".term .xterm-accessibility-tree").last).to_contain_text("Launches self-serve plan for teams under 20", timeout=10000)
    stage("05-run-it", s5, page)

    def s6():
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("The fork in the road")
        page.locator(".file-pane:not([hidden]) .view-lines").click()
        page.keyboard.press("Meta+ArrowDown")
        page.keyboard.press("Enter")
        page.keyboard.type('if has_source:')
        page.keyboard.press('Enter')
        page.keyboard.type('print("Worth a look")')
        page.keyboard.press('Enter')
        page.keyboard.press("Backspace")  # Monaco auto-indents; step back out for else
        page.keyboard.type('else:')
        page.keyboard.press('Enter')
        page.keyboard.type('print("Skip for now")')
        page.keyboard.press("Meta+Enter")  # straight after typing: the run must see this edit
        expect(page.locator(".term .xterm-accessibility-tree").last).to_contain_text("Worth a look", timeout=10000)
        expect(page.locator(".editor .save")).to_have_text("Saved", timeout=6000)
        text = server(page, "/api/lessons/cs101-01/files/scout.py")["text"]
        assert text.endswith('if has_source:\n    print("Worth a look")\nelse:\n    print("Skip for now")'), repr(text)
    stage("06-fork", s6, page)

    def s7():
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Break it on purpose")
    stage("07-break-it", s7, page)

    def s8():
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Your rule, in code")
        expect(page.locator(".task .badge")).to_have_text("No AI on this one")
        page.get_by_role("button", name="My signal isn't there. Add it").click()
        name = page.locator(".signal input")
        name.fill("class")
        expect(page.locator(".signal .warn")).to_contain_text("already means something in Python")
        name.fill("raised_money")
        page.locator(".tags button").nth(1).click()
        page.wait_for_timeout(800)
        sig = server(page, "/api/lessons/cs101-01/state")["answers"].get("my_signal")
        assert sig == {"name": "raised_money", "has": [2]}, f"signal saved as {sig}"
        page.get_by_role("button", name="Remove this signal").click()
        page.wait_for_timeout(800)
        sig = server(page, "/api/lessons/cs101-01/state")["answers"].get("my_signal", "missing")
        assert sig is None, f"signal after removal: {sig}"
    stage("08-your-rule", s8, page)

    def s9():
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Scout vs your gut")
        page.get_by_role("button", name="Check").click()
        expect(page.locator(".check .pass")).to_be_visible(timeout=20000)
        expect(page.locator(".stone")).to_have_count(6)
        expect(page.locator(".meter")).to_contain_text("of 6")
        page.wait_for_timeout(1500)
    stage("09-check", s9, page)

    def leave_mid_edit():
        page.locator(".file-pane:not([hidden]) .view-lines").click()
        page.keyboard.press("Meta+ArrowDown")
        page.keyboard.press("Enter")
        page.keyboard.type("# saved on the way out")
        page.locator(".fwd").click()  # the editor unmounts on the next step
        page.wait_for_timeout(1200)
        text = server(page, "/api/lessons/cs101-01/files/scout.py")["text"]
        assert "# saved on the way out" in text, "the edit typed just before leaving was lost"
        page.locator(".steps-nav button").first.click()  # back to the check step for the tutor
        expect(page.locator(".step-title")).to_have_text("Scout vs your gut")
    stage("09b-leave-mid-edit", leave_mid_edit, page)

    def tutor():
        page.locator(".ask input").fill("why does = not mean equals?")
        page.locator(".ask input").press("Enter")
        expect(page.locator(".talk-list .ans").last).to_contain_text("store", timeout=15000)
    stage("10-tutor", tutor, page)

    def s11():
        page.locator(".talk-head button").click()
        page.locator(".fwd").click()
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Which rule wins?")
        expect(page.locator(".kindle")).to_be_visible(timeout=6000)
        page.wait_for_timeout(1400)
    stage("11-kindle", s11, page)

    def persists():
        page.reload()
        expect(page.locator(".step-title")).to_have_text("Which rule wins?", timeout=8000)
        page.locator(".diamonds button").nth(1).click()
        expect(page.locator('.stage .ucard.yes')).to_have_count(2)
    stage("12-reload-keeps-progress", persists, page)

    print("page errors:", errors[:3] or "none")
    print("RESULT:", "all passed" if not fails else f"{len(fails)} failed: {fails}")
    b.close()
