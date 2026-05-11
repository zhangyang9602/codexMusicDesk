const { Tray, Menu, nativeImage } = require('electron')

function createTrayController(mainWindow, playerController) {
  const icon = nativeImage.createFromDataURL(
    'data:image/svg+xml;base64,' +
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="16" fill="#111827"/><path d="M22 18v28l24-14z" fill="#7c8cff"/></svg>'
      ).toString('base64')
  )
  const tray = new Tray(icon)

  const updateMenu = () => {
    const state = playerController.getState()
    const menu = Menu.buildFromTemplate([
      { label: '显示/隐藏', click: () => (mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show()) },
      { label: state.isPlaying ? '暂停' : '播放', click: () => playerController.toggle() },
      { type: 'separator' },
      {
        label: '退出',
        click: () => {
          mainWindow.destroy()
          process.exit(0)
        }
      }
    ])
    tray.setContextMenu(menu)
  }

  tray.setToolTip('Codex Music Desk')
  tray.on('click', () => {
    if (mainWindow.isVisible()) {
      mainWindow.hide()
    } else {
      mainWindow.show()
      mainWindow.focus()
    }
  })
  updateMenu()
  return {
    destroy() {
      tray.destroy()
    },
    refresh() {
      updateMenu()
    }
  }
}

module.exports = { createTrayController }
