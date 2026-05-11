const { globalShortcut } = require('electron')

function registerShortcuts(mainWindow, playerController) {
  globalShortcut.register('MediaPlayPause', () => {
    playerController.toggle()
  })

  globalShortcut.register('MediaNextTrack', () => {
    playerController.next()
  })

  globalShortcut.register('MediaPreviousTrack', () => {
    playerController.prev()
  })

  mainWindow.on('closed', () => {
    globalShortcut.unregisterAll()
  })
}

module.exports = { registerShortcuts }

