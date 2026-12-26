# DafCal

**On plan or off plan, you're covered.** The dream agentic floating calendar: a see-through planner that stays above your other windows and finds a new time for whatever slips.

- **Did you finish?** When a block ends unticked, a pop-up offers four answers with real times: done, continue until, squeeze into the end of the day, or move to your clearest hours tomorrow.
- **Two weeks, three weeks or a month** on top, the day as one bar of sky, and a scrolling task list below.
- **Twelve skies** that follow the clock and blend into each other.
- **Pull** a block or stretch its edge, and whatever it lands on makes room.
- **Tap** a block to move it 15 minutes, an hour, to the next gap, or to tomorrow.
- **Shift the rest of today** when you are running late. Fixed plans stay where they are.
- **Check-ins** every 5 minutes: the window opens, turns solid, shows what is on now and what is left today, then goes back to how it was.

`site/` is the website and live demo, in plain HTML, CSS and JavaScript. `mac/` is the Mac app, a small Swift shell around the same calendar.

## Put it online

1. Push this folder to GitHub.
2. In the repository, open Settings, then Pages, and choose GitHub Actions as the source. `.github/workflows/pages.yml` then publishes `site/`.

The Download button points to `site/download/DafCal-mac.zip`, set by the `dafcal-download` tag in `site/index.html`.

## Build the Mac app

Needs a Mac with Apple's Command Line Tools (`xcode-select --install`).

    bash mac/build.sh     # builds for Apple and Intel Macs, and refreshes the zip
    bash mac/test.sh      # tests the built app with a throwaway plan, about 40 seconds; hands off the keyboard

The app is signed locally and not notarized, so macOS asks people to allow it once in System Settings, Privacy & Security. Notarizing it needs an Apple Developer account.

## Where things live

| File | What it does |
| --- | --- |
| `site/core.js` | The plan: repeats, gaps, making room, shifting the day, typed commands, `.ics` files |
| `site/app.js` | Everything you see: calendar, check-ins, reminders, setup |
| `site/host.js` | What differs between the web page, the Mac app and a window installed from Claude |
| `site/avatar.js` | The optional avatar |
| `mac/main.swift` | Floating window, menu bar, shortcut, notifications |

## Privacy

The Mac app keeps the plan in `~/Library/Application Support/DafCal/plan.json` and sends nothing anywhere. It does not look at your screen or at other apps.
