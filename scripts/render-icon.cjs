// Renders build/icon.svg to a transparent 1024×1024 PNG using Electron itself, so
// the icon can be regenerated without a design tool.
const { app, BrowserWindow } = require('electron')
const path = require('node:path')
const fs = require('node:fs')

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    frame: false,
    transparent: true,
    webPreferences: { offscreen: false },
  })

  await win.loadFile(path.join(__dirname, '..', 'build', 'icon-preview.html'))
  await new Promise((resolve) => setTimeout(resolve, 600))

  const image = await win.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 })
  fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon.png'), image.toPNG())
  console.log('wrote build/icon.png')
  app.quit()
})
