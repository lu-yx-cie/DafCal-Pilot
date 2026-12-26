// DafCal for Mac. A clear, borderless window that floats above every app and shows ../site/app.html.
// The page draws everything. This file gives it what a page cannot have: floating, the Dock and menu bar
// icons, a shortcut, notifications and a file on disk. It never looks at your screen or at other apps.
import AppKit
import Carbon.HIToolbox
import ServiceManagement
import UserNotifications
import WebKit

final class Panel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
}
/// Lets the first click act, even while another app is in front
final class Web: WKWebView {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

final class App: NSObject, NSApplicationDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate, UNUserNotificationCenterDelegate, NSMenuDelegate {
    var win: Panel!, web: Web!, item: NSStatusItem!, tray: [[String: String]] = [], hot: EventHotKeyRef?
    let env = ProcessInfo.processInfo.environment
    var testing: Bool { env["DAFCAL_TEST"] != nil }
    lazy var folder: URL = {
        let base = env["DAFCAL_DATA"].map { URL(fileURLWithPath: $0) } ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("DafCal")
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base
    }()
    var plan: URL { folder.appendingPathComponent("plan.json") }
    var tall: CGFloat = 860, collapsed = false
    var mouseAt: () -> NSPoint = { NSEvent.mouseLocation }, held: () -> Bool = { NSEvent.pressedMouseButtons & 1 == 1 } // replaced in the test
    enum Grab { case none, move, size }
    var grab = Grab.none, downAt = NSPoint.zero, frame0 = NSRect.zero, moved = false, answer: ((Any?, String?) -> Void)?
    let activity = ProcessInfo.processInfo.beginActivity(options: .userInitiatedAllowingIdleSystemSleep, reason: "Reminders arrive on time")

    func applicationDidFinishLaunching(_ n: Notification) {
        menus(); window(); status(); hotkey(); mouse()
        UNUserNotificationCenter.current().delegate = self
        let t = Timer(timeInterval: 2, repeats: true) { [weak self] _ in self?.tell(["k": "shown"]) } // a hidden page slows its own clock, so this one keeps check-ins on time
        RunLoop.main.add(t, forMode: .common)
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in self?.tell(["k": "shown"]) }
        NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in self?.keepOnScreen() }
        if testing { SelfTest(self).run() }
    }

    // MARK: window
    func window() {
        let conf = WKWebViewConfiguration()
        conf.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "dafcal")
        conf.mediaTypesRequiringUserActionForPlayback = []
        conf.websiteDataStore = .nonPersistent()
        if let d = try? Data(contentsOf: plan) {
            if (try? JSONSerialization.jsonObject(with: d)) != nil, let s = String(data: d, encoding: .utf8) {
                conf.userContentController.addUserScript(WKUserScript(source: "window.__DAFCAL_SAVED=\(js(s))", injectionTime: .atDocumentStart, forMainFrameOnly: true))
            } else { // never overwrite a file we could not read
                try? FileManager.default.moveItem(at: plan, to: folder.appendingPathComponent("plan-unreadable-\(Int(Date().timeIntervalSince1970)).json"))
            }
        }
        let area = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1200, height: 800)
        let h = min(860, area.height - 40)
        win = Panel(contentRect: NSRect(x: area.maxX - 460, y: area.maxY - h - 20, width: 440, height: h), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        win.title = "DafCal"
        win.isOpaque = false; win.backgroundColor = .clear; win.hasShadow = false
        win.level = .floating; win.hidesOnDeactivate = false; win.isReleasedWhenClosed = false; win.becomesKeyOnlyIfNeeded = false
        win.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        web = Web(frame: win.contentView!.bounds, configuration: conf)
        web.autoresizingMask = [.width, .height]
        web.setValue(false, forKey: "drawsBackground"); web.underPageBackgroundColor = .clear
        web.navigationDelegate = self; web.uiDelegate = self
        win.contentView!.addSubview(web)
        if !testing, let s = UserDefaults.standard.string(forKey: "frame") {
            let r = NSRectFromString(s); if r.width >= 340, r.height >= 100 { win.setFrame(r, display: false) }
            tall = max(480, UserDefaults.standard.double(forKey: "tall"))
        }
        keepOnScreen()
        let site = Bundle.main.resourceURL!.appendingPathComponent("site")
        web.loadFileURL(site.appendingPathComponent("app.html"), allowingReadAccessTo: site)
        if !testing { win.orderFrontRegardless() }
    }
    func keepOnScreen() {
        guard let a = (win.screen ?? NSScreen.main)?.visibleFrame else { return }
        var r = win.frame
        r.size.height = min(r.height, a.height); r.size.width = min(r.width, a.width)
        r.origin.x = min(max(r.minX, a.minX - r.width + 90), a.maxX - 90)
        r.origin.y = min(max(r.minY, a.minY), a.maxY - r.height)
        if r != win.frame { win.setFrame(r, display: true) }
    }
    func remember() { guard !testing else { return }; UserDefaults.standard.set(NSStringFromRect(win.frame), forKey: "frame"); UserDefaults.standard.set(Double(tall), forKey: "tall") }
    /// height 0 means the full calendar; anything else is the collapsed strip
    func fit(_ h: CGFloat) {
        if h > 0, !collapsed, win.frame.height > 260 { tall = win.frame.height }
        if h == 0, !collapsed { return }
        collapsed = h > 0
        var r = win.frame; let top = r.maxY; r.size.height = h > 0 ? max(100, h) : tall; r.origin.y = top - r.height
        win.setFrame(r, display: true); keepOnScreen(); remember()
    }
    @objc func show() { win.orderFrontRegardless(); tell(["k": "shown"]) }
    @objc func toggle() { if win.isVisible { win.orderOut(nil) } else { show(); win.makeKey() } }
    @objc func settings() { show(); win.makeKey(); tell(["k": "open", "v": "panel"]) }
    func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows: Bool) -> Bool { show(); win.makeKey(); return false }

    // The window follows the mouse itself, because a clear window has no title bar to hold
    func mouse() {
        NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .leftMouseDragged, .leftMouseUp]) { [weak self] e in
            guard let s = self else { return e }
            let p = s.mouseAt()
            if e.type == .leftMouseDown { s.finish(); s.downAt = p; s.frame0 = s.win.frame; return e }
            guard s.grab != .none else { return e }
            if e.type == .leftMouseUp { s.finish(); return e }
            let dx = p.x - s.downAt.x, dy = p.y - s.downAt.y
            if !s.moved, hypot(dx, dy) < 5 { return nil }
            s.moved = true
            if s.grab == .move { s.win.setFrameOrigin(NSPoint(x: s.frame0.minX + dx, y: s.frame0.minY + dy)) }
            else {
                let w = min(1100, max(340, s.frame0.width + dx)), h = max(s.collapsed ? s.frame0.height : 380, s.frame0.height - (s.collapsed ? 0 : dy))
                s.win.setFrame(NSRect(x: s.frame0.minX, y: s.frame0.maxY - h, width: w, height: h), display: true)
            }
            return nil
        }
    }
    func finish() {
        if grab != .none { if grab == .size, !collapsed { tall = win.frame.height }; grab = .none; keepOnScreen(); remember() }
        answer?(moved, nil); answer = nil; moved = false
    }

    // MARK: messages from the page
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard m.frameInfo.isMainFrame, m.frameInfo.request.url?.isFileURL == true, let b = m.body as? [String: Any], let k = b["k"] as? String else { return reply(nil, "ignored") }
        switch k {
        case "save":
            guard let j = b["j"] as? String else { break }
            do { try Data(j.utf8).write(to: plan, options: .atomic); return reply(true, nil) } catch { NSLog("DafCal could not save: \(error)"); return reply(nil, "not saved") }
        case "pop": let hid = !win.isVisible; show(); return reply(hid, nil) // the page hides it again after a check-in
        case "hide": win.orderOut(nil)
        case "fit": fit(CGFloat((b["h"] as? NSNumber)?.doubleValue ?? 0))
        case "drag", "resize":
            guard held() else { return reply(false, nil) }
            grab = k == "drag" ? .move : .size; answer = reply; return
        case "tray": item.button?.title = (b["title"] as? String).map { $0.isEmpty ? "" : " " + $0 } ?? ""; tray = b["items"] as? [[String: String]] ?? []
        case "icon":
            if let i = image(b["app"]) { NSApp.applicationIconImage = i }
            if let i = image(b["bar"]) { i.size = NSSize(width: 18, height: 18); item.button?.image = i }
        case "file": return save(b["name"] as? String ?? "dafcal.txt", b["text"] as? String ?? "", reply)
        case "notify": return notify(b["body"] as? String ?? "", b["first"] as? Bool ?? false, reply)
        default: break
        }
        reply(true, nil)
    }
    func image(_ v: Any?) -> NSImage? { (v as? String)?.split(separator: ",").last.flatMap { Data(base64Encoded: String($0)) }.flatMap(NSImage.init(data:)) }
    func js(_ s: String) -> String { String(data: try! JSONSerialization.data(withJSONObject: [s]), encoding: .utf8)! + "[0]" }
    func tell(_ m: [String: Any]) {
        guard let d = try? JSONSerialization.data(withJSONObject: m), let s = String(data: d, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.dafcalHost&&dafcalHost(\(s))", completionHandler: nil)
    }
    func save(_ name: String, _ text: String, _ reply: @escaping (Any?, String?) -> Void) {
        NSApp.activate(ignoringOtherApps: true)
        let p = NSSavePanel(); p.nameFieldStringValue = name; p.level = .modalPanel
        p.begin { r in
            guard r == .OK, let u = p.url else { return reply(false, nil) }
            do { try Data(text.utf8).write(to: u, options: .atomic); reply(true, nil) } catch { reply(nil, "not saved") }
        }
    }
    func webView(_ w: WKWebView, runOpenPanelWith q: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping ([URL]?) -> Void) {
        NSApp.activate(ignoringOtherApps: true)
        let p = NSOpenPanel(); p.level = .modalPanel; p.begin { done($0 == .OK ? p.urls : nil) }
    }
    /// The page may only ever be the one inside the app
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler d: @escaping (WKNavigationActionPolicy) -> Void) { d(a.request.url?.isFileURL == true ? .allow : .cancel) }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { // start again from the saved file
        w.removeFromSuperview(); let f = win.frame; win.orderOut(nil); window(); win.setFrame(f, display: true); collapsed = false
    }

    // MARK: notifications
    func notify(_ body: String, _ first: Bool, _ reply: @escaping (Any?, String?) -> Void) {
        let c = UNUserNotificationCenter.current()
        func post(_ ok: Bool) {
            if ok { let n = UNMutableNotificationContent(); n.title = "DafCal"; n.body = body; n.sound = .default; c.add(UNNotificationRequest(identifier: UUID().uuidString, content: n, trigger: nil)) }
            DispatchQueue.main.async { reply(ok, nil) }
        }
        if first { c.requestAuthorization(options: [.alert, .sound]) { ok, _ in post(ok) } } else { c.getNotificationSettings { post($0.authorizationStatus == .authorized) } }
    }
    func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification, withCompletionHandler h: @escaping (UNNotificationPresentationOptions) -> Void) { h([.banner, .sound]) }
    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler h: @escaping () -> Void) { DispatchQueue.main.async { self.show(); h() } }

    // MARK: menus and the shortcut
    func menus() {
        let main = NSMenu(), a = NSMenu(), e = NSMenu(title: "Edit")
        a.addItem(withTitle: "Show or Hide", action: #selector(toggle), keyEquivalent: "")
        a.addItem(withTitle: "Settings…", action: #selector(settings), keyEquivalent: ",")
        a.addItem(.separator()); a.addItem(withTitle: "Quit DafCal", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        for (t, s, k) in [("Cut", "cut:", "x"), ("Copy", "copy:", "c"), ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a")] { e.addItem(withTitle: t, action: Selector((s)), keyEquivalent: k) }
        for m in [a, e] { let i = NSMenuItem(); i.submenu = m; main.addItem(i) }
        NSApp.mainMenu = main
    }
    func status() {
        item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        item.button?.imagePosition = .imageLeft; item.button?.image = NSImage(systemSymbolName: "calendar", accessibilityDescription: "DafCal")
        let m = NSMenu(); m.delegate = self; item.menu = m
    }
    func menuNeedsUpdate(_ m: NSMenu) {
        m.removeAllItems()
        func add(_ t: String, _ s: Selector, _ o: Any? = nil) -> NSMenuItem { let i = NSMenuItem(title: t, action: s, keyEquivalent: ""); i.target = self; i.representedObject = o; m.addItem(i); return i }
        _ = add(win.isVisible ? "Hide DafCal" : "Show DafCal", #selector(toggle)); m.addItem(.separator())
        if tray.isEmpty { m.addItem(withTitle: "Nothing planned today", action: nil, keyEquivalent: "") }
        for t in tray { _ = add(t["t"] ?? "", #selector(tick(_:)), t["id"]) }
        let late = NSMenuItem(title: "Shift the rest of today", action: nil, keyEquivalent: ""), sub = NSMenu()
        for (n, s) in [(-15, "15 minutes earlier"), (15, "15 minutes later"), (30, "30 minutes later"), (60, "1 hour later")] { let i = NSMenuItem(title: s, action: #selector(shift(_:)), keyEquivalent: ""); i.target = self; i.tag = n; sub.addItem(i) }
        late.submenu = sub; m.addItem(.separator()); m.addItem(late)
        m.addItem(.separator()); _ = add("Settings…", #selector(settings))
        add("Open at login", #selector(login)).state = SMAppService.mainApp.status == .enabled ? .on : .off
        m.addItem(withTitle: "Quit DafCal", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    }
    @objc func tick(_ i: NSMenuItem) { tell(["k": "tick", "id": i.representedObject as? String ?? ""]) }
    @objc func shift(_ i: NSMenuItem) { tell(["k": "late", "n": i.tag]) }
    @objc func login() { let s = SMAppService.mainApp; do { if s.status == .enabled { try s.unregister() } else { try s.register() } } catch { NSSound.beep() } }
    func hotkey() { // Option + Shift + D
        guard !testing else { return }
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in DispatchQueue.main.async { (NSApp.delegate as? App)?.toggle() }; return noErr }, 1, &spec, nil, nil)
        RegisterEventHotKey(UInt32(kVK_ANSI_D), UInt32(optionKey | shiftKey), EventHotKeyID(signature: 0x44414643, id: 1), GetApplicationEventTarget(), 0, &hot)
    }
}

let app = NSApplication.shared, delegate = App()
app.setActivationPolicy(ProcessInfo.processInfo.environment["DAFCAL_TEST"] == nil ? .regular : .accessory)
app.delegate = delegate
app.run()
