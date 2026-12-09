# Node-Foundation-Project

A desktop widget that reads my Notion tasks and Gmail, labels each item `urgent`,
`needs attention` or `handled`, and keeps the list on top of other windows.

## Running it

```sh
npm install
npm start        # build, then open the widget
npm run dev      # live reload while working on the UI
```

`.env` is required (see `.env.example`): a Notion token + database ID, a Gemini key,
and the Google OAuth client for Gmail.

## Expanded view and notes

The window has three sizes. The chevron in the title bar (or `⌘E`) toggles default (360×540) ↔
expanded (760×684); the chick button beside it (or `⌘M`) shrinks to chick view (96×96). The chick
view is just the chick on the same walnut and frame: click him to hop and open the default view.

In the expanded size the
list becomes three columns — urgent, needs attention, handled — and a **Reminders** tab appears
beside **Tasks**. It always opens compact; expanding is a deliberate action.

Clicking any row opens a popup with the item's label, reason, when, module and status, plus a note
field. The whole widget stays read-only against Notion and Gmail; notes and reminders are stored
on this Mac only:

```
~/Library/Application Support/Briefing/briefing-notes.json
```

Reminders are free-standing (`＋ Add reminder`): add, mark done, delete. Deleting an item from its popup
moves it to Handled (greyed and struck through) rather than removing it silently; the same popup offers
Restore, or Delete permanently, which purges the id so a refresh cannot bring it back. Gmail rows also link out to the message in your browser. Notes are attached to an
item id, so they follow the task across refreshes. Deleting the file resets both.

## Start at login

The widget can start automatically when you sign in.

- Toggle: the **Widget → Start at login** checkbox in the macOS menu bar
- The setting is stored by macOS, so it survives restarts
- **Development caveat:** running from `npm start`, macOS registers the *Electron
  binary*, not the widget. The setting is only meaningful once the app is packaged
  (`npm run package`) and run from the built `.app`.
- `npx electron scripts/check-login-item.cjs` prints whether the setting round-trips
  on this machine, and leaves it switched off.

Only one instance runs at a time: launching again focuses the existing window rather
than opening a second copy.

## Packaging

```sh
npm run package
```

Builds `release/Briefing-0.1.0-arm64.dmg` and a `.zip`, plus `release/mac-arm64/Briefing.app`.

**Where configuration lives.** A packaged app has no repo, so it reads `.env` from its own data
folder instead:

```
~/Library/Application Support/Briefing/.env
~/Library/Application Support/Briefing/.secrets/       (gmail tokens + OAuth client JSON)
```

Copy them there once after building. In development the repo's `.env` and `.secrets/` are used,
unchanged. The app prints which file it loaded on startup — check that line first if it seems to
have no credentials.

**Unsigned build.** There is no Apple Developer ID, so macOS will warn on first launch. Either
right-click the app → **Open**, or clear the quarantine flag:

```sh
xattr -dr com.apple.quarantine "/Applications/Briefing.app"
```

**Known gaps:** the default Electron icon is used, and `npm run package` is only tested on
arm64 macOS.
