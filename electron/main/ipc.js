const { ipcMain } = require('electron')

function registerIpc({
  mainWindow,
  playerController,
  libraryController,
  onlineController,
  downloadController,
  cacheController,
  lyricsController,
  streamResolver,
  settingsController,
  userMediaRepository,
  app
}) {
  const sendPlayerState = (state) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('player:state-changed', state)
    }
  }

  playerController.subscribe(sendPlayerState)

  ipcMain.handle('player:get-state', () => playerController.getState())
  ipcMain.handle('player:play', (_event, track) => playerController.play(track))
  ipcMain.handle('player:pause', () => playerController.pause())
  ipcMain.handle('player:toggle', () => playerController.toggle())
  ipcMain.handle('player:next', () => playerController.next())
  ipcMain.handle('player:prev', () => playerController.prev())
  ipcMain.handle('player:seek', (_event, payload) => playerController.seek(payload))
  ipcMain.handle('player:sync-progress', (_event, payload) => playerController.syncProgress(payload))
  ipcMain.handle('player:complete-track', () => playerController.completeTrack())
  ipcMain.handle('player:set-volume', (_event, payload) => playerController.setVolume(payload))
  ipcMain.handle('player:load-queue', (_event, tracks, startIndex) => playerController.loadQueue(tracks, startIndex))
  ipcMain.handle('player:play-queue-index', (_event, index) => playerController.playQueueIndex(index))
  ipcMain.handle('player:remove-queue-index', (_event, index) => playerController.removeQueueIndex(index))
  ipcMain.handle('player:move-queue-index-to-next', (_event, index) =>
    playerController.moveQueueIndexToNext(index)
  )
  ipcMain.handle('player:clear-queue', () => playerController.clearQueue())
  ipcMain.handle('library:scan', (event, rootPath) =>
    libraryController.scan(rootPath, {
      onProgress: (payload) => event.sender.send('library:scan:progress', payload),
      onBatch: (payload) => event.sender.send('library:scan:batch', payload),
      onComplete: (summary) => event.sender.send('library:scan:complete', { summary }),
      onError: (payload) => event.sender.send('library:scan:error', payload)
    })
  )
  ipcMain.handle('library:get-scan-status', (_event, rootPath) => libraryController.getScanStatus(rootPath))
  ipcMain.handle('library:list-tracks', () => libraryController.listTracks())
  ipcMain.handle('online:search-songs', (_event, keyword) => onlineController.searchSongs(keyword))
  ipcMain.handle('online:resolve-stream-url', (_event, track) => streamResolver.resolve(track))
  ipcMain.handle('online:resolve-stream-url-fresh', (_event, track) =>
    streamResolver.resolve(track, { forceRefresh: true })
  )
  ipcMain.handle('online:get-lyrics', (_event, track) => lyricsController.getLyrics(track))
  ipcMain.handle('online:retry-lyrics', (_event, track) => lyricsController.getLyrics(track))
  ipcMain.handle('download:start', (_event, track) => downloadController.downloadTrack(track))
  ipcMain.handle('download:status', (_event, trackKey) => downloadController.getStatus(trackKey))
  ipcMain.handle('download:cancel', (_event, jobId) => downloadController.cancel(jobId))
  ipcMain.handle('favorites:list', () => userMediaRepository.listFavorites())
  ipcMain.handle('favorites:save', (_event, track) => userMediaRepository.saveFavorite(track))
  ipcMain.handle('favorites:remove', (_event, trackId) => userMediaRepository.removeFavorite(trackId))
  ipcMain.handle('favorites:toggle', (_event, track) => userMediaRepository.toggleFavorite(track))
  ipcMain.handle('cache:get-stats', () => cacheController.getStats())
  ipcMain.handle('cache:clear', (_event, group) => cacheController.clear(group))
  ipcMain.handle('cache:clear-all', () => cacheController.clearAll())
  ipcMain.handle('settings:get', () => settingsController.getState())
  ipcMain.handle('settings:save', (_event, settings) => settingsController.update(settings))
  ipcMain.handle('settings:reset', () => settingsController.reset())
  ipcMain.handle('app:restart', () => {
    if (app) {
      app.relaunch()
      app.quit()
    }
  })
  ipcMain.handle('window:show', () => mainWindow.show())
  ipcMain.handle('window:hide', () => mainWindow.hide())
  ipcMain.handle('window:toggle', () => {
    if (mainWindow.isVisible()) {
      mainWindow.hide()
    } else {
      mainWindow.show()
      mainWindow.focus()
    }
  })
}

module.exports = { registerIpc }
