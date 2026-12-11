# Deskmate

A read-only macOS desktop widget that merges Notion and Gmail into one glanceable task
list. Every item is labelled **urgent**, **needs attention** or **handled**, with a short
reason, and the window stays on top of everything else.

<img src="docs/screenshot.png" alt="Expanded Deskmate window: three columns of tasks on walnut, with the animated window scene above" width="720">

## What it does

- **One list** from four sources: a Notion task database, a Notion capture page, a Notion
  calendar database, and Gmail.
- **Labels with reasons** from an LLM (Gemini), with fixed rules as a fallback so the list
  is never unlabelled.
- **Three window sizes**: default 360×540, expanded 760×684, and a 96×96 chick view.
- **A small animated scene** whose sky follows the time of day and how bad the week is.
- **Notes and reminders** stored locally, plus per-email dismiss and restore.
- **Read-only** against Notion and Gmail. Nothing is written, archived or completed there.

## How it works

```
Notion tasks · capture page · calendar      Gmail
              │                              │
              └──────────────┬───────────────┘
                             ▼
                     agents (Gemini)
                             │  if Gemini fails
                             ▼        ▼
                   one labelled list · fixed rules
                             ▼
                  Electron + React widget
```

- **Frontend:** Electron + React, CSS-only scene (no image assets).
- **Backend:** Node modules in `electron/` and `agents/`; one agent per source, plus an
  orchestrator that labels the merged list.
- **APIs:** Notion, Gmail and Gemini. Calendar mapping is deterministic and uses no model.
- **Limits:** a refresh is capped at 15 seconds; sources degrade independently, and Gmail
  classifications are cached per email for the rest of the day.

## Requirements

- macOS (built and tested on Apple silicon)
- Node.js 20+
- A Notion integration token, a Gemini API key, and a Google OAuth client for Gmail

## Setup

```sh
npm install
cp .env.example .env      # then fill in the values below
npm run gmail:auth        # one-time Google sign-in, writes .secrets/gmail-tokens.json
npm start                 # build and open the widget
```

`.env` keys:

| Key | Purpose |
|---|---|
| `NOTION_TOKEN` | Notion integration token |
| `NOTION_DB_ID` | the task database |
| `NOTION_PAGE_ID` | the capture page (optional) |
| `NOTION_CALENDAR_ID` | the calendar database (optional) |
| `GEMINI_API_KEY` | labels and tidies unstructured text (optional; rules work without it) |
| `GOOGLE_CREDENTIALS_FILE` | path to the Google OAuth client JSON (or use `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`) |

Gmail is read-only (`gmail.readonly`). `npm run gmail:auth` opens the browser, and the
resulting refresh token is stored in `.secrets/`, which is gitignored.

## Scripts

| Command | What it does |
|---|---|
| `npm start` | build, then launch the widget |
| `npm run dev` | Vite dev server + Electron, live reload |
| `npm run build` | build the renderer only |
| `npm run package` | build a `.dmg`, `.zip` and `.app` into `release/` |
| `npm run gmail:auth` | one-time Google sign-in for Gmail |
| `npm run notion:check` / `gmail:check` | prove each service is readable |
| `npm run agent:notion` / `agent:gmail` | run a source agent against real data |
| `npm run test:*` | offline tests (see below) |

## Views and interaction

| Action | Result |
|---|---|
| Chevron in the title bar, or `⌘E` | default ↔ expanded |
| Chick button, or `⌘M` | shrink to the 96×96 chick view |
| Click the chick | hop, then reopen the default view |
| Click a row | popup: label, reason, date, module, status, note |
| `Esc` / `⌘↵` in the popup | close / save the note |
| Click the chick on the sill | pick him up; arrows walk, space/↑ jumps, `Esc` puts him down |

The widget opens as the chick; click him, or press `⌘E`, to open the default view. The sky is
drawn from the clock and the number of urgent
items: dawn, day, evening and night, each clear or cloudy, plus a storm that stays constant.

## Data on this Mac

Everything except the source accounts lives here:

```
~/Library/Application Support/Deskmate/
├── .env                     configuration (packaged app only; dev reads the repo)
├── .secrets/gmail-tokens.json
├── briefing-cache.json      last briefing, for an instant first paint
└── briefing-notes.json      item notes, reminders, dismissed and purged ids
```

In development the repo's `.env` and `.secrets/` are used instead. Deleting
`briefing-notes.json` resets notes, reminders and dismissals but leaves credentials alone.

**Deleting rows:** dismissing an email in its popup moves it to Handled (greyed and struck
through) and can be restored. “Delete permanently” removes it for good and stops a refresh
from bringing it back. Notes are keyed by item id, so they follow a task across refreshes.

## Tests

Offline and fast:

```sh
npm run test:cache               # cache read/write, versions, corrupt files
npm run test:refresh-merge       # a failed refresh keeps the previous list
npm run test:dedupe              # the same task in two places appears once
npm run test:calendar            # calendar mapping (no model)
npm run test:notion-page         # page reader stops at the next heading
npm run test:time-of-day         # dawn/day/evening/night boundaries
npm run test:orchestrator-contract
npm run test:orchestrator-rules  # rules scored against a hand-labelled set
npm run test:refresh-budget      # 15s cap, deadlines, fallbacks
npm run test:notes               # notes, reminders, dismissed and purged ids
npm run test:views               # the three window sizes and the chevron
```

`test:orchestrator`, `test:notion-page-agent` and the `agent:*` scripts hit Gemini and real
accounts, so they cost quota and are run by hand.

## Packaging

```sh
npm run package
```

Produces `release/Deskmate-0.1.0-arm64.dmg`, a `.zip` and `release/mac-arm64/Deskmate.app`.

- The build is **unsigned**: right-click → **Open** on first launch, or
  `xattr -dr com.apple.quarantine "/Applications/Deskmate.app"`.
- A packaged app has no repo, so it reads `.env` and `.secrets/` from its data folder
  (`~/Library/Application Support/Deskmate/`). Copy them there once after building.
- **Start at login** is a checkbox in the macOS menu bar. It only works from the packaged
  app, because macOS registers the Electron binary in development.
- Only one instance runs at a time; launching again focuses the existing window.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| “Gmail needs signing in again” | the OAuth app is in Testing, where refresh tokens expire after 7 days. Run `npm run gmail:auth` again |
| “Couldn't reach the AI service” | Gemini 503 or slow; retry. Labels fall back to rules, so the list stays usable |
| Refresh takes ~15 s | a source is slow and hit the cap; the list still populates from what arrived |
| Calendar is empty | the calendar source only shows events from today to Sunday |
| Packaged app has no data | copy `.env` and `.secrets/` into `~/Library/Application Support/Deskmate/` |
| Dock icon bounces and vanishes | another copy (dev or packaged) already holds the single-instance lock |

## Known limitations

- **No in-app sign-in yet.** Connecting someone else's accounts is deferred; Google OAuth
  apps in Testing can only admit listed test users until verified.
- Gmail refresh tokens expire every 7 days in Testing; the demo build needs re-auth.
- The app icon is Electron's default, and packaging is only tested on arm64 macOS.
- Tokens are stored as `0600` files, not in the Keychain.
- No Notion or Gmail writes by design: completing a task still happens in Notion.

## Credits

- Fonts: **Madimi One** and **DM Sans**, both SIL Open Font License, bundled via Fontsource.
- The window, sill, sky, chick and plant are drawn in SVG/CSS — no third-party artwork.
- Built with Electron, React, Vite, and the Notion, Google and Gemini APIs.
