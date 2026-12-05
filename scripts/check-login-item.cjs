// Proves the login-item API round-trips on this machine, then leaves it OFF.
//
//   npx electron scripts/check-login-item.cjs
//
// In development macOS registers the Electron binary rather than the widget, which
// is why this ends by disabling it again — you do not want a login item pointing at
// a development build.
//
const { app } = require('electron')

app.whenReady().then(() => {
  const before = app.getLoginItemSettings().openAtLogin

  app.setLoginItemSettings({ openAtLogin: true })
  const afterEnable = app.getLoginItemSettings().openAtLogin

  app.setLoginItemSettings({ openAtLogin: false })
  const afterDisable = app.getLoginItemSettings().openAtLogin

  console.log(
    JSON.stringify({ before, afterEnable, afterDisable, roundTrip: afterEnable === true && afterDisable === false }, null, 2),
  )

  app.quit()
})
