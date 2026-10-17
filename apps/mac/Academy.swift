// Academy for macOS: one window around the local Academy server. Launching starts the server (scripts/academy-up),
// the page loads with this session's token, and quitting stops the server again. No browser, no network.

import AppKit
import WebKit

let repo = URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("agent-academy")
let dataDir = URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Library/Application Support/Academy")
let base = "http://127.0.0.1:8765"

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    var window: NSWindow!
    var web: WKWebView!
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
        web = WKWebView(frame: window.contentView!.bounds, configuration: config)
        web.autoresizingMask = [.width, .height]
        web.navigationDelegate = self
        web.uiDelegate = self
        web.setValue(false, forKey: "drawsBackground")
        web.isHidden = true
        window.contentView!.addSubview(web)

        splash.font = NSFont.systemFont(ofSize: 15, weight: .medium)
        splash.textColor = NSColor(red: 0.95, green: 0.78, blue: 0.42, alpha: 1)
        splash.alignment = .center
        splash.frame = NSRect(x: 0, y: size.height / 2 - 12, width: size.width, height: 24)
        splash.autoresizingMask = [.width, .minYMargin, .maxYMargin]
        window.contentView!.addSubview(splash)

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
        splash.isHidden = true
        web.isHidden = false
    }

    /// Stay on the local Academy; anything else opens in the default browser.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = action.request.url, url.host == "127.0.0.1", url.port == 8765 {
            decisionHandler(.allow)
        } else {
            if let url = action.request.url { NSWorkspace.shared.open(url) }
            decisionHandler(.cancel)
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
                     mi("Quality Report", #selector(goQuality(_:)), "3"), .separator(),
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
