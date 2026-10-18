// Academy for macOS: one window around the local Academy server. Launching starts the server (scripts/academy-up),
// the page loads with this session's token, and quitting stops the server again. His own ChatGPT can sit beside the
// lesson (View > ChatGPT, Cmd+G): a separate web view with its own storage, which the lesson can only type into.

import AppKit
import WebKit

let repo = URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("agent-academy")
let dataDir = URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Library/Application Support/Academy")
let base = "http://127.0.0.1:8765"

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    var window: NSWindow!
    var web: WKWebView!
    var chat: WKWebView!
    var split: NSSplitView!
    var chatURL: NSKeyValueObservation?
    let splash = NSTextField(labelWithString: "Lighting the lantern…")

    func applicationDidFinishLaunching(_ note: Notification) {
        buildMenu()
        let screen = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let size = NSSize(width: min(1440, screen.width * 0.94), height: min(900, screen.height * 0.94))
        window = NSWindow(
            contentRect: NSRect(origin: .zero, size: size),
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered, defer: false)
        window.title = "Academy"
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = NSColor(red: 0.008, green: 0.02, blue: 0.02, alpha: 1)
        window.minSize = NSSize(width: 1100, height: 700)
        window.setFrameAutosaveName("AcademyMain")
        if !window.setFrameUsingName("AcademyMain") { window.center() }

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.userContentController.add(self, name: "askChatGPT")
        web = WKWebView(frame: window.contentView!.bounds, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.setValue(false, forKey: "drawsBackground")
        web.isHidden = true

        split = NSSplitView(frame: window.contentView!.bounds)
        split.isVertical = true
        split.dividerStyle = .thin
        split.autoresizingMask = [.width, .height]
        split.addArrangedSubview(web)
        chat = makeChat()
        chat.isHidden = true
        split.addArrangedSubview(chat)
        window.contentView!.addSubview(split)

        splash.font = NSFont.systemFont(ofSize: 15, weight: .medium)
        splash.textColor = NSColor(red: 0.95, green: 0.78, blue: 0.42, alpha: 1)
        splash.alignment = .center
        splash.frame = NSRect(x: 0, y: size.height / 2 - 12, width: size.width, height: 24)
        splash.autoresizingMask = [.width, .minYMargin, .maxYMargin]
        window.contentView!.addSubview(splash)

        // Cmd+G opens or hides ChatGPT even while the page has focus (the web view would otherwise take the key).
        NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            let mods = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
            guard mods == .command, event.charactersIgnoringModifiers?.lowercased() == "g", let self else { return event }
            self.toggleChat(nil)
            return nil
        }

        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        startServer()
    }

    /// Run academy-up (start, or restart after code changes), then load the page with the session token.
    func startServer() {
        DispatchQueue.global(qos: .userInitiated).async {
            let up = Process()
            up.executableURL = URL(fileURLWithPath: "/bin/zsh")
            up.arguments = [repo.appendingPathComponent("scripts/academy-up").path, "--no-open"]
            up.standardOutput = FileHandle.nullDevice
            up.standardError = FileHandle.nullDevice
            do { try up.run(); up.waitUntilExit() } catch {}
            let token = (try? String(contentsOf: dataDir.appendingPathComponent("session-token"), encoding: .utf8))?
                .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            DispatchQueue.main.async {
                guard !token.isEmpty, up.terminationStatus == 0, let url = URL(string: "\(base)/#/?token=\(token)") else {
                    self.splash.stringValue = "The Academy didn't start. The log is in ~/Library/Application Support/Academy/server.log"
                    return
                }
                self.web.load(URLRequest(url: url))
            }
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView === web else { return }
        splash.isHidden = true
        web.isHidden = false
    }

    /// The Academy stays on the local server and anything else opens in the default browser. The ChatGPT panel is
    /// a browser of its own, so sign-in can go wherever it needs to.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if webView === chat {
            decisionHandler(.allow)
        } else if let url = action.request.url, url.host == "127.0.0.1", url.port == 8765 {
            decisionHandler(.allow)
        } else {
            if let url = action.request.url { NSWorkspace.shared.open(url) }
            decisionHandler(.cancel)
        }
    }

    /// Links that want a new window: sign-in stays in the ChatGPT panel; everything else opens in the browser.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = action.request.url else { return nil }
        let signIn = ["chatgpt.com", "openai.com", "google.com", "apple.com", "live.com", "microsoftonline.com"]
        if webView === chat, let host = url.host, signIn.contains(where: { host == $0 || host.hasSuffix("." + $0) }) {
            chat.load(URLRequest(url: url))
        } else {
            NSWorkspace.shared.open(url)
        }
        return nil
    }

    // ---------- ChatGPT beside the lesson ----------

    /// His ChatGPT, in its own persistent storage (never the Academy's), as Safari so Google sign-in works.
    func makeChat() -> WKWebView {
        let config = WKWebViewConfiguration()
        if #available(macOS 14.0, *) {
            config.websiteDataStore = WKWebsiteDataStore(forIdentifier: UUID(uuidString: "6F1C2B8A-6E0B-4C35-9A51-3A6E9C2D7B11")!)
        } else {
            config.websiteDataStore = .nonPersistent()
        }
        let view = WKWebView(frame: .zero, configuration: config)
        view.customUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15"
        view.navigationDelegate = self
        view.uiDelegate = self
        view.allowsBackForwardNavigationGestures = true
        // Remember the chat he was in, so the panel reopens there.
        chatURL = view.observe(\.url) { view, _ in
            if let url = view.url, url.host == "chatgpt.com" { UserDefaults.standard.set(url.absoluteString, forKey: "lastChatGPT") }
        }
        return view
    }

    @objc func toggleChat(_ sender: Any?) {
        if chat.isHidden { showChat() } else { chat.isHidden = true }
    }

    func showChat() {
        if chat.url == nil {
            let last = UserDefaults.standard.string(forKey: "lastChatGPT").flatMap { URL(string: $0) }
            chat.load(URLRequest(url: last ?? URL(string: "https://chatgpt.com/")!))
        }
        guard chat.isHidden else { return }
        chat.isHidden = false
        split.layoutSubtreeIfNeeded()
        split.setPosition(split.bounds.width - max(440, split.bounds.width * 0.34), ofDividerAt: 0)
    }

    /// The lesson asks: open the panel and put the step into ChatGPT's message box. He reads it and presses send;
    /// nothing is sent for him, and nothing is read back. Only the local Academy page can ask.
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "askChatGPT", message.frameInfo.isMainFrame,
              message.frameInfo.securityOrigin.host == "127.0.0.1", message.frameInfo.securityOrigin.port == 8765,
              let body = message.body as? [String: Any], let text = body["text"] as? String,
              !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        showChat()
        prefill(String(text.prefix(8000)))
    }

    /// Type into ChatGPT's message box once it exists (it may still be loading), the way a paste would.
    func prefill(_ text: String, attempt: Int = 0) {
        let js = """
        const box = document.querySelector('div.ProseMirror[contenteditable="true"]') || document.querySelector('#prompt-textarea');
        if (!box) return false;
        box.focus();
        document.execCommand('selectAll', false);
        const data = new DataTransfer();
        data.setData('text/plain', text);
        // ChatGPT's editor handles a paste (and cancels the event); if nothing did, type it instead.
        const unhandled = box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
        if (unhandled) document.execCommand('insertText', false, text);
        return true;
        """
        chat.callAsyncJavaScript(js, arguments: ["text": text], in: nil, in: .page) { result in
            if case .success(let done) = result, (done as? Bool) == true {
                self.window.makeFirstResponder(self.chat)
            } else if attempt < 30 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.prefill(text, attempt: attempt + 1) }
            }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    /// Quitting the app stops the server it started.
    func applicationWillTerminate(_ note: Notification) {
        if let pid = try? String(contentsOf: dataDir.appendingPathComponent("server.pid"), encoding: .utf8),
           let n = Int32(pid.trimmingCharacters(in: .whitespacesAndNewlines)) {
            kill(n, SIGTERM)
        }
    }

    @objc func reloadPage(_ sender: Any?) { web.reload() }
    @objc func goHome(_ sender: Any?) { web.evaluateJavaScript("location.hash = '#/'", completionHandler: nil) }
    @objc func goChart(_ sender: Any?) { web.evaluateJavaScript("location.hash = '#/chart'", completionHandler: nil) }
    @objc func goQuality(_ sender: Any?) { web.evaluateJavaScript("location.hash = '#/quality'", completionHandler: nil) }
    @objc func goWorld(_ sender: Any?) { web.evaluateJavaScript("location.hash = '#/world'", completionHandler: nil) }

    /// The standard menus. Edit is what makes copy, paste and select-all work inside the page.
    func buildMenu() {
        let main = NSMenu()
        func add(_ title: String, _ items: [NSMenuItem]) {
            let item = NSMenuItem(); let menu = NSMenu(title: title)
            items.forEach { menu.addItem($0) }
            item.submenu = menu; main.addItem(item)
        }
        func mi(_ title: String, _ action: Selector?, _ key: String, _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let i = NSMenuItem(title: title, action: action, keyEquivalent: key); i.keyEquivalentModifierMask = mods; return i
        }
        add("Academy", [mi("Hide Academy", #selector(NSApplication.hide(_:)), "h"), .separator(),
                        mi("Quit Academy", #selector(NSApplication.terminate(_:)), "q")])
        add("Edit", [mi("Undo", Selector(("undo:")), "z"), mi("Redo", Selector(("redo:")), "Z"), .separator(),
                     mi("Cut", #selector(NSText.cut(_:)), "x"), mi("Copy", #selector(NSText.copy(_:)), "c"),
                     mi("Paste", #selector(NSText.paste(_:)), "v"), mi("Select All", #selector(NSText.selectAll(_:)), "a")])
        add("View", [mi("The Lantern", #selector(goHome(_:)), "1"), mi("The Chart", #selector(goChart(_:)), "2"),
                     mi("Quality Report", #selector(goQuality(_:)), "3"), mi("Veilwood", #selector(goWorld(_:)), "4"), .separator(),
                     mi("ChatGPT", #selector(toggleChat(_:)), "g"), .separator(),
                     mi("Reload", #selector(reloadPage(_:)), "r"),
                     mi("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])])
        add("Window", [mi("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"),
                       mi("Close", #selector(NSWindow.performClose(_:)), "w")])
        NSApp.mainMenu = main
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
