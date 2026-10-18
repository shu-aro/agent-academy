"""Exercise real project editing, terminal input, interruption and reconnect in both browser engines."""
from __future__ import annotations

import os
import sys
from pathlib import Path

from playwright.sync_api import Page, expect, sync_playwright

base, token, shots = sys.argv[1].rstrip("/"), sys.argv[2], Path(sys.argv[3])
failures: list[str] = []


def request(page: Page, path: str, method: str = "GET", body: dict | None = None) -> dict:
    """Call this isolated test server with the browser's session token."""
    return page.evaluate("""async ({path, method, body}) => {
      const response = await fetch(path, {method, headers: {
        'X-Academy-Token': localStorage.getItem('academy-token'), 'Content-Type': 'application/json'
      }, ...(body === null ? {} : {body: JSON.stringify(body)})});
      if (!response.ok) throw new Error(await response.text());
      return response.json();
    }""", {"path": path, "method": method, "body": body})


with sync_playwright() as playwright:
    browser = playwright.webkit.launch(headless=True) if os.environ.get("E2E_BROWSER") == "webkit" else playwright.chromium.launch(channel="chrome", headless=True)
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.add_init_script("""{
      const NativeSocket = window.WebSocket;
      window.WebSocket = class extends NativeSocket {
        constructor(...args) { super(...args); window.playgroundTestSocket = this; }
      };
    }""")
    errors: list[str] = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(f"{base}/#/lesson/cs101-01?token={token}")
    expect(page.locator(".step-title")).to_be_visible(timeout=10000)
    original = request(page, "/api/lessons/cs101-01/state")
    # Restore the walkthrough's lesson state when finished; use the real setup button again.
    request(page, "/api/lessons/cs101-01/state", "PUT", {"step": 4})
    page.reload()
    try:
        expect(page.locator(".step-title")).to_have_text("Run it", timeout=10000)
        setup = page.get_by_role("button", name="Set up my Scout folder")
        if setup.count():
            setup.click()
        expect(page.get_by_role("button", name="Open scout.py", exact=True)).to_be_visible(timeout=10000)
        page.get_by_role("button", name="Open scout.py", exact=True).click()
        expect(page.locator(".editor .save")).to_have_text("Saved", timeout=10000)
        old_file = request(page, "/api/lessons/cs101-01/workspace/file?path=scout.py")
        editor = page.locator(".file-pane:not([hidden]) .view-lines")
        editor.click()
        page.keyboard.press("Meta+A")
        page.keyboard.insert_text("print('PLAYGROUND_SAVED_42')\n")
        page.locator(".shell button.act").click()
        expect(page.locator(".editor .save")).to_have_text("Saved", timeout=10000)
        saved = request(page, "/api/lessons/cs101-01/workspace/file?path=scout.py")
        assert saved["text"] == "print('PLAYGROUND_SAVED_42')\n", saved
        output = page.locator(".term .xterm-accessibility-tree")
        expect(output).to_contain_text("PLAYGROUND_SAVED_42", timeout=10000)
        print("PASS setup, explorer, edit, save and run")

        terminal_input = page.locator(".xterm-helper-textarea")
        terminal_input.focus()
        page.keyboard.type("printf 'INTERRUPT_BEGIN\\n'; sleep 30; printf 'SLEEP_FINISHED\\n'")
        page.keyboard.press("Enter")
        expect(output).to_contain_text("INTERRUPT_BEGIN", timeout=5000)
        page.wait_for_timeout(300)
        page.keyboard.press("Control+C")
        page.keyboard.type("printf 'INTERRUPTED_OK\\n'")
        page.keyboard.press("Enter")
        expect(output).to_contain_text("INTERRUPTED_OK", timeout=5000)
        # Verify the shell actually returned from sleep, rather than matching terminal input echo.
        terminal_input.focus()
        page.keyboard.type("printf 'RECOVER_%s\\n' 931")
        page.keyboard.press("Enter")
        expect(output).to_contain_text("RECOVER_931", timeout=5000)
        print("PASS sleep interrupted and shell recovered")

        page.reload()
        expect(page.locator(".terminal-status")).to_have_text("Connected", timeout=10000)
        expect(page.locator(".term .xterm-accessibility-tree")).to_contain_text("RECOVER_931", timeout=10000)
        expect(page.locator(".file-pane:not([hidden]) .view-lines")).to_contain_text("PLAYGROUND_SAVED_42", timeout=10000)
        print("PASS reload reattaches and replays terminal history")

        # A dropped socket must reconnect without a page reload or a second shell.
        page.context.set_offline(True)
        page.evaluate("window.playgroundTestSocket.close()")
        expect(page.locator(".terminal-status")).to_have_text("Reconnecting…", timeout=15000)
        page.context.set_offline(False)
        expect(page.locator(".terminal-status")).to_have_text("Connected", timeout=15000)
        expect(page.locator(".term .xterm-accessibility-tree")).to_contain_text("RECOVER_931", timeout=10000)
        print("PASS dropped socket reconnects")
        page.screenshot(path=str(shots / "playground-wide.png"))

        # External edits must block navigation until the learner chooses the version to keep.
        request(page, "/api/lessons/cs101-01/workspace/file", "PUT", {"path": "scout.py", "text": "print('outside')\n"})
        editor.click()
        page.keyboard.press("Meta+A")
        page.keyboard.insert_text("print('mine')\n")
        expect(page.get_by_role("button", name="Keep mine")).to_be_visible(timeout=5000)
        page.locator(".fwd").click()
        expect(page.locator(".step-title")).to_have_text("Run it")
        page.get_by_role("button", name="Keep mine").click()
        expect(page.locator(".editor .save")).to_have_text("Saved", timeout=5000)
        assert request(page, "/api/lessons/cs101-01/workspace/file?path=scout.py")["text"] == "print('mine')\n"
        print("PASS mtime conflict blocks navigation and keep-mine saves")
        request(page, "/api/lessons/cs101-01/workspace/file", "PUT", {"path": "scout.py", "text": old_file["text"]})
        page.set_viewport_size({"width": 1000, "height": 900})
        left = page.locator(".lesson-left").bounding_box()
        playground = page.locator(".playground").bounding_box()
        assert left and playground and playground["y"] >= left["y"] + left["height"]
        page.screenshot(path=str(shots / "playground-stacked.png"), full_page=True)
        assert not errors, errors
        print("PASS narrow layout stacks and no browser errors")
    except Exception as error:
        failures.append(str(error))
        print("FAIL playground ->", str(error).splitlines()[0][:250])
        page.screenshot(path=str(shots / "playground-failure.png"))
    finally:
        page.context.set_offline(False)
        request(page, "/api/lessons/cs101-01/state", "PUT", {"step": original["step"]})
        browser.close()
    print("RESULT:", "all passed" if not failures else f"{len(failures)} failed")
