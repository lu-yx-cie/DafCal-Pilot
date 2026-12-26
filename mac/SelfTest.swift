// Run with DAFCAL_TEST=<folder> DAFCAL_DATA=<empty folder>. Checks the built app and writes pictures. Never touches the real plan.
import AppKit
import WebKit

final class SelfTest {
    let a: App, out: URL
    init(_ a: App) { self.a = a; out = URL(fileURLWithPath: ProcessInfo.processInfo.environment["DAFCAL_TEST"]!) }
    func js(_ s: String) async -> Any? { do { return try await a.web.callAsyncJavaScript(s, contentWorld: .page) } catch { print("js error: \(error)"); return nil } }
    func wait(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1e9)) }
    var fails = 0
    let part = ProcessInfo.processInfo.environment["DAFCAL_PART"] ?? "" // "checks", "mouse", or everything
    func check(_ ok: Bool, _ what: String) { print((ok ? "ok    " : "FAIL  ") + what); if !ok { fails += 1 } }
    /// How solid the page is in an empty gap, and inside the calendar
    @MainActor func alpha(_ name: String) async -> (Double, Double) {
        await wait(0.6)
        guard let i = try? await a.web.takeSnapshot(configuration: nil), let t = i.tiffRepresentation, let b = NSBitmapImageRep(data: t) else { return (-1, -1) }
        try? b.representation(using: .png, properties: [:])?.write(to: out.appendingPathComponent(name + ".png"))
        let k = Double(b.pixelsWide) / Double(i.size.width)
        let p = (await js("const r=document.querySelector('#card').getBoundingClientRect(),q=document.querySelector('#now').getBoundingClientRect();return [3,300,r.left+8,q.bottom-4]") as? [Double]) ?? [1, 1, 1, 1]
        return (Double(b.colorAt(x: Int(p[0] * k), y: Int(p[1] * k))?.alphaComponent ?? -1), Double(b.colorAt(x: Int(p[2] * k), y: Int(p[3] * k))?.alphaComponent ?? -1))
    }
    func run() { Task { @MainActor in
        a.win.orderFrontRegardless(); await wait(2.5)
        check(await js("return U.live&&U.mode==='setup'") as? Bool == true, "first run opens the plan builder")
        _ = await js("A.close();S.name='Maya';A.blank();add('Essay',today(),Math.max(0,Math.floor(mins())-10),Math.min(1440,Math.floor(mins())+50),'big');S.op=40;save();draw();return 1")
        if part != "mouse" { for i in 0..<12 {
            let sky = await js("S.ping=0;U.pulse=null;S.sky=\(i);SK.pos=null;draw();return skyName()") as? String ?? "?"
            let (gap, card) = await alpha(sky)
            check(gap >= 0 && gap < 0.02, "\(sky): the gap around the card is clear (\(String(format: "%.2f", gap)))"); check(card > 0.2 && card < 0.75, "\(sky): the card is see-through at 40% (\(String(format: "%.2f", card)))")
        }
        _ = await js("document.documentElement.style.setProperty('background','#000','important');return 1")
        let (bad, _) = await alpha("control"); check(bad > 0.98, "control: a solid sheet behind the page would be caught (\(String(format: "%.2f", bad)))")
        _ = await js("document.documentElement.style.removeProperty('background');return 1")
        check(a.win.level == .floating && a.win.collectionBehavior.contains(.canJoinAllSpaces) && !a.win.isOpaque, "the window floats, on every desktop")
        let h = a.win.frame.height, top = a.win.frame.maxY
        _ = await js("A.min();return 1"); await wait(0.5); let strip = a.win.frame.height; check(strip < 190 && a.win.frame.maxY == top, "collapses in place to \(Int(strip)) points")
        // The check-in, on a pretend clock that is moved past the next 5 minute mark
        _ = await js("S.ping=5;S.stay=2;S.op=10;S.wake=0;S.sleep=1440;S.ev=[];U.off=0;clock.now=()=>new Date(new Date().setHours(10,1,0,0)+U.off);U.slot='';add('Essay',today(),580,660,'big');add('Call Sam',today(),720,750,'people');for(const o of occ(today()))fired('go'+o.id+o.s);save();draw();return 1")
        await wait(1.5); check(await js("return !U.pulse&&S.min") as? Bool == true, "no check-in before 5 minutes are up")
        _ = await js("U.off=4*60000+1000;return 1"); await wait(1.6)
        check(await js("return !!U.pulse") as? Bool == true && a.win.frame.height == h && a.win.frame.maxY == top, "at 5 minutes a collapsed window opens to its full \(Int(h)) points")
        let (_, solid) = await alpha("checkin"); check(solid > 0.9, "a window set to 10% turns solid for it (\(String(format: "%.2f", solid)))")
        let words = await js("return document.querySelector('#card').innerText") as? String ?? ""; check(words.contains("Essay") && words.contains("Call Sam"), "it names what is on now and what is left today")
        check(!a.win.isKeyWindow || !NSApp.isActive, "it does not take over the app in front")
        await wait(3.5); check(await js("return !U.pulse&&S.min&&S.op===10") as? Bool == true && a.win.frame.height == strip, "then it collapses and goes faint again by itself")
        await wait(1); check(await js("return !U.pulse") as? Bool == true, "only one check-in per 5 minutes")
        a.win.orderOut(nil); _ = await js("U.off+=300000;return 1"); for _ in 0..<30 where !a.win.isVisible { await wait(0.2) }; check(a.win.isVisible, "a hidden window comes back for a check-in"); for _ in 0..<40 where a.win.isVisible { await wait(0.2) }; check(!a.win.isVisible, "and hides again after"); a.show()
        _ = await js("U.off+=300000;return 1"); await wait(1.6); _ = await js("S.stay=1;document.querySelector('#pro').dispatchEvent(new PointerEvent('pointermove'));return 1"); await wait(4); check(await js("return !!U.pulse") as? Bool == true, "it stays while you are using it")
        _ = await js("A.gotIt();U.paused=true;U.off+=300000;return 1"); await wait(1.6); check(await js("return !U.pulse") as? Bool == true, "paused means no check-ins"); _ = await js("U.paused=false;S.wake=700;S.ev=S.ev.filter(e=>e.t!=='Essay');U.off+=300000;return 1"); await wait(1.6); check(await js("return !U.pulse") as? Bool == true, "nothing before you wake")
        // Shifting
        let shifted = await js("""
          S.wake=420;S.sleep=1380;S.ping=0;S.ev=[];const T=today(),at=t=>{const e=S.ev.find(e=>e.t===t);return e.d===T?e.s+'-'+e.z:'later'},r=[];
          add('A',T,600,660);add('B',T,660,720);add('Fixed',T,780,840,'meet',{fix:true});add('C',T,840,900);add('Late',T,1320,1380);
          const was=plan();act(()=>{pushRest(30)});r.push(at('A')==='600-690',at('B')==='690-750',at('Fixed')==='780-840',at('C')==='870-930',at('Late')==='later');A.undo();r.push(plan()===was);
          U.pick=S.ev[1].id+'|'+T;S.ev[2].fix=false;A.sh('60');r.push(at('B')==='720-780',at('Fixed')==='780-840');A.sh('15');r.push(at('B')==='735-795',at('Fixed')==='795-855',at('C')==='855-915');A.sh('tom');r.push(at('B')==='later'&&S.ev[1].s===765);
          act(()=>{pushRest(-15)});r.push(at('Fixed')==='780-840',at('C')==='840-900');return r.map((x,i)=>x?'':i+' '+JSON.stringify(S.ev.map(e=>[e.t,e.d===T,e.s,e.z]))).filter(Boolean).join(' / ')
          """) as? String; check(shifted == "", "shifting moves everything in order, around fixed blocks, and undoes (\(shifted ?? "error"))")
        // The calendar on top, and the sky by the clock
        let spans = await js("S.view='list';const r=[];for(const v of ['2','3','m']){A.span(v);r.push(document.querySelectorAll('#cal .cg button').length)}A.span('2');return r.join()") as? String ?? ""; check(spans.hasPrefix("14,21,") && ["28", "35", "42"].contains(String(spans.dropFirst(6))), "the calendar shows 2 weeks, 3 weeks or a month (\(spans))")
        let hours = await js("return [3,4.5,5.25,6,7.5,12,16.5,17.5,18.5,19.25,19.75,20.5,21.5].map(h=>SKIES[Math.round(wrap(skyU(h*60)))%12][0]).join()") as? String; check(hours == "Night,First light,Dawn,Sunrise,Morning,Day,Late afternoon,Golden hour,Sunset,Afterglow,Dusk,Twilight,Night", "the clock moves through all twelve skies in order")
        // A block ends unticked while the window is collapsed and faint
        _ = await js("U.pulse=null;U.pick=null;U.later={};S.ping=0;S.wake=420;S.sleep=1380;S.best='afternoon';S.op=10;S.ev=[];U.off=0;S.min=true;add('Read',today(),540,602,'deep');add('Slides',today(),660,720,'deep');add('Call',today(),720,750,'people',{fix:true});add('Late',today(),1290,1380,'deep');for(const o of occ(today()))fired('go'+o.id+o.s);save();draw();return 1"); await wait(1.2)
        check(await js("return !document.querySelector('.pc')&&S.min") as? Bool == true, "nothing is asked while the block is running")
        _ = await js("U.off=120000;return 1"); await wait(2)
        let ask = await js("return document.querySelector('.pc')?.innerText||''") as? String ?? ""; let (_, firm) = await alpha("popup")
        check(ask.contains("Did you finish “Read”?") && a.win.frame.height == h && firm > 0.9, "a missed block opens the window, solid, with the pop-up (\(String(format: "%.2f", firm)))")
        check(["Yes, done", "Continue until", "Squeeze into end of day", "Move to tomorrow, 1:30 pm"].allSatisfy { ask.contains($0) }, "it has the four answers")
        let four = await js("""
          const T=today(),at=t=>{const e=S.ev.find(e=>e.t===t);return(e.d===T?'':'+'+gap(T,e.d)+' ')+e.s+'-'+e.z},hit=()=>{const l=occ(T);return l.some((x,i)=>l.some((y,j)=>j>i&&x.s<y.z&&y.s<x.z))},r=[],was=plan(),id=()=>asking().o.id,press=q=>document.querySelector('.pc [data-a='+q+']').click();
          const z=contTo(asking().o);document.querySelector('.pc [data-a=mAdj][data-v="15"]').click();r.push(contTo(asking().o)===z+15);press('mCont');r.push(at('Read')==='540-'+(z+15),!hit(),at('Call')==='720-750',!asking());A.undo();r.push(plan()===was);
          press('mTail');const e=S.ev.find(e=>e.t==='Read');r.push(e.d===T&&e.z<=1380&&e.s>=1290&&e.z-e.s>=15,!hit(),at('Call')==='720-750');r.push(at('Late')==='1225-1315'&&at('Slides')==='660-720');const tailAt=at('Read')+' after '+at('Late');A.undo();r.push(plan()===was);
          press('mBest');r.push(at('Read')==='+1 810-872');A.undo();r.push(plan()===was);
          press('mYes');r.push(!!occ(T).find(o=>o.t==='Read').done,!asking());return r.every(Boolean)?'ok '+tailAt:r.map((x,i)=>x?'':i).join(' ')+JSON.stringify(S.ev.map(e=>[e.t,e.d,e.s,e.z]))
          """) as? String ?? "error"; check(four.hasPrefix("ok"), "each answer does what it says, overlaps nothing, and undoes (\(four))")
        _ = await js("A.undo();U.later={};S.min=true;U.pulse=null;S.fired={};checkIn(false,true);return 1"); await wait(4)
        check(await js("return !!document.querySelector('.pc')&&!!U.pulse") as? Bool == true, "the pop-up waits for an answer")
        _ = await js("document.querySelector('.pc [data-a=mLater]').click();return 1"); for _ in 0..<75 where await js("return !!U.pulse") as? Bool == true { await wait(0.2) }
        check(await js("return !U.pulse&&!document.querySelector('.pc')") as? Bool == true, "closing it asks again later and collapses the window")
        _ = await js("clock.now=()=>new Date();S.wake=420;S.op=40;S.ev=[];add('Essay',today(),Math.max(0,Math.floor(mins())-10),Math.min(1440,Math.floor(mins())+50),'big');U.pick=null;U.remind=null;U.pulse=null;S.min=true;save();draw();return 1"); await wait(0.4); a.show()
        _ = await js("A.min();U.mode=null;return 1"); await wait(0.5); check(a.win.frame.height == h, "opens again at its old height")
        await wait(1); let saved = (try? String(contentsOf: a.plan, encoding: .utf8)) ?? ""
        check(saved.contains("Essay") && saved.contains("Maya"), "the plan is saved to its file"); check(a.tray.contains { ($0["t"] ?? "").contains("Essay") }, "the menu bar lists today's blocks")
        a.tell(["k": "tick", "id": a.tray.first?["id"] ?? ""]); await wait(0.5); check(await js("return occ(today())[0].done?true:false") as? Bool == true, "ticking from the menu bar works")
        check(NSApp.applicationIconImage.size.width >= 128 && a.item.button?.image?.size.width == 18, "the logo is the Dock and menu bar icon")
        let r = await js("S.snd.on=true;sound();const ok=!!SND.rain;S.snd.on=false;sound();return ok") as? Bool; check(r == true, "the background sound starts")
        if let u = await js("return await portrait(1024)") as? String, let d = Data(base64Encoded: String(u.split(separator: ",").last!)) { try? d.write(to: out.appendingPathComponent("icon.png")) }
        }
        if part != "checks" {
        // Mouse and keyboard, sent only to this app
        var at = NSPoint.zero, down = false; a.mouseAt = { at }; a.held = { down }
        func mouse(_ t: NSEvent.EventType, _ p: NSPoint) { at = p; down = t != .leftMouseUp; let o = a.win.frame.origin
            NSApp.postEvent(NSEvent.mouseEvent(with: t, location: NSPoint(x: p.x - o.x, y: p.y - o.y), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: a.win.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1)!, atStart: false) }
        func spot(_ q: String) async -> NSPoint { let r = (await js("const r=document.querySelector('\(q)').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]") as? [Double]) ?? [0, 0]; return NSPoint(x: a.win.frame.minX + r[0], y: a.win.frame.maxY - r[1]) }
        func pull(_ q: String, _ dx: Double, _ dy: Double) async { let p = await spot(q); mouse(.leftMouseDown, p); await wait(0.25); for i in 1...4 { mouse(.leftMouseDragged, NSPoint(x: p.x + dx * Double(i) / 4, y: p.y + dy * Double(i) / 4)); await wait(0.03) }; mouse(.leftMouseUp, NSPoint(x: p.x + dx, y: p.y + dy)); await wait(0.25) }
        a.win.setFrame(NSRect(x: 300, y: 200, width: 430, height: 600), display: true); await wait(0.3); var f = a.win.frame
        await pull("#ttl", -60, 20); check(a.win.frame.minX == f.minX - 60 && a.win.frame.minY == f.minY + 20, "drags by its title"); f = a.win.frame
        await pull("#orb", 40, 0); check(a.win.frame.minX == f.minX + 40, "drags by its icon (\(Int(a.win.frame.minX - f.minX)))"); check(await js("return U.mode===null") as? Bool == true, "dragging the icon does not also open the panel"); f = a.win.frame
        await pull("#grip", 80, -30); check(a.win.frame.width == f.width + 80 && a.win.frame.height == f.height + 30 && a.win.frame.maxY == f.maxY, "resizes from its corner")
        let o = await spot("#orb"); mouse(.leftMouseDown, o); await wait(0.1); mouse(.leftMouseUp, o); await wait(0.3); check(await js("return U.mode==='panel'") as? Bool == true, "a click on the icon opens the panel"); _ = await js("A.close();return 1")
        a.win.makeKey(); let i = await spot("#say-in"); mouse(.leftMouseDown, i); await wait(0.1); mouse(.leftMouseUp, i); await wait(0.2)
        for ch in "gym" { NSApp.postEvent(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: a.win.windowNumber, context: nil, characters: String(ch), charactersIgnoringModifiers: String(ch), isARepeat: false, keyCode: 0)!, atStart: false) }
        await wait(0.4); let typed = await js("return document.querySelector('#say-in').value") as? String; check(typed?.contains("gym") == true, // your own typing may land here too
               "typing works without leaving the app in front (\(typed ?? "nothing"))")
        await wait(0.5); a.webViewWebContentProcessDidTerminate(a.web); await wait(2); check(await js("return S.name==='Maya'&&S.ready&&occ(today()).length===1") as? Bool == true, "opening again brings the plan back")
        }
        print(fails == 0 ? "ALL OK" : "\(fails) FAILED"); exit(fails == 0 ? 0 : 1)
    } }
}
