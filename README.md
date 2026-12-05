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
