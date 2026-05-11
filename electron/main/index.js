const { app, BrowserWindow } = require('electron')
const path = require('node:path')
const { registerIpc } = require('./ipc')
const { createTrayController } = require('./tray')
const { registerShortcuts } = require('./shortcuts')
const { createPlayerController } = require('./player')
const { createUserMediaRepository } = require('./user-media-repository')
const { createSettingsController } = require('./settings-controller')
const { createCacheController } = require('./cache-controller')
const { scanLibrary } = require('./library')
const { createStreamResolver } = require('./online/stream-resolver')
const { createNetEaseClient } = require('./online/netease-client')
const { createLyricsService } = require('./lyrics-service')
const { createLyricsAlignmentService } = require('./lyrics-alignment-service')
const { createDownloadService } = require('./download-service')
const {
  createSourceId,
  listCachedTracks,
  loadScanState
} = require('./library-repository')

let mainWindow
let trayController
let playerController
let libraryController
let onlineController
let lyricsController
let lyricsAlignmentController
let downloadController
let cacheController
let streamResolver
let settingsController
let userMediaRepository

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1180,
    minHeight: 760,
    title: 'Codex Music Desk',
    backgroundColor: '#111111',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    console.log(`[renderer:${level}] ${message} (${sourceId}:${line})`)
  })
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[did-fail-load] ${errorCode} ${errorDescription} ${validatedURL}`)
  })
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('[render-process-gone]', details)
  })

  mainWindow.loadFile(path.join(__dirname, '../../index.html'))
  mainWindow.webContents.openDevTools({ mode: 'detach' })

  mainWindow.on('close', (event) => {
    if (!app.isQuiting && settingsController?.getState().closeToTray) {
      event.preventDefault()
      mainWindow.hide()
    }
  })
}

app.whenReady().then(() => {
  settingsController = createSettingsController({
    app,
    userDataDir: app.getPath('userData')
  })
  settingsController.hydrate().then(() => {
    playerController = createPlayerController({
      initialVolume: settingsController.getState().rememberVolume ? settingsController.getState().volume : 0.8,
      stateFilePath: path.join(app.getPath('userData'), 'player-state.json')
    })
    const libraryCacheDir = path.join(app.getPath('userData'), 'library')
    const cacheDir = path.join(app.getPath('userData'), 'cache')
    cacheController = createCacheController({
      userDataDir: app.getPath('userData'),
      libraryCacheDir,
      cacheDir
    })
    onlineController = createNetEaseClient()
    streamResolver = createStreamResolver({
      cacheDir,
      neteaseClient: onlineController
    })
    lyricsAlignmentController = createLyricsAlignmentService({
      cacheDir
    })
    lyricsController = createLyricsService({
      cacheDir,
      fetchLyrics: async (track) => onlineController.fetchLyrics(track),
      alignLyrics: async (track) => lyricsAlignmentController.getAlignment(track)
    })
    downloadController = createDownloadService({
      cacheDir,
      libraryCacheDir,
      resolveStreamUrl: async (track) => streamResolver.resolve(track, { forceRefresh: true }),
      onLibraryRefresh: async (record) => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        mainWindow.webContents.send('library:scan:batch', {
          mode: 'downloaded',
          tracks: [record]
        })
      }
    })
    libraryController = {
      scan: (rootPath, events = {}) =>
        scanLibrary(rootPath, {
          cacheDir: libraryCacheDir,
          artworkCacheDir: path.join(libraryCacheDir, 'artwork'),
          fallbackCoverPath: path.join(libraryCacheDir, 'fallback', 'default-cover.png'),
          ...events
        }),
      getScanStatus: (rootPath) => loadScanState(libraryCacheDir, createSourceId(rootPath)),
      listTracks: () => listCachedTracks(libraryCacheDir)
    }
    userMediaRepository = createUserMediaRepository({
      filePath: path.join(app.getPath('userData'), 'user-media.json')
    })
    playerController.hydrate().then(() => {
      createWindow()
      registerIpc({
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
      })
      trayController = createTrayController(mainWindow, playerController)
      registerShortcuts(mainWindow, playerController)
    })
  })
})

app.on('before-quit', () => {
  app.isQuiting = true
  if (trayController) trayController.destroy()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
