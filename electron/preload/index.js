const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  player: {
    getState: () => ipcRenderer.invoke('player:get-state'),
    play: (track) => ipcRenderer.invoke('player:play', track),
    pause: () => ipcRenderer.invoke('player:pause'),
    toggle: () => ipcRenderer.invoke('player:toggle'),
    next: () => ipcRenderer.invoke('player:next'),
    prev: () => ipcRenderer.invoke('player:prev'),
    seek: (position) => ipcRenderer.invoke('player:seek', position),
    syncProgress: (payload) => ipcRenderer.invoke('player:sync-progress', payload),
    completeTrack: () => ipcRenderer.invoke('player:complete-track'),
    setVolume: (volume) => ipcRenderer.invoke('player:set-volume', volume),
    loadQueue: (tracks, startIndex = 0) => ipcRenderer.invoke('player:load-queue', tracks, startIndex),
    playQueueIndex: (index) => ipcRenderer.invoke('player:play-queue-index', index),
    removeQueueIndex: (index) => ipcRenderer.invoke('player:remove-queue-index', index),
    moveQueueIndexToNext: (index) => ipcRenderer.invoke('player:move-queue-index-to-next', index),
    clearQueue: () => ipcRenderer.invoke('player:clear-queue'),
    onStateChanged: (listener) => {
      const wrappedListener = (_event, state) => listener(state)
      ipcRenderer.on('player:state-changed', wrappedListener)
      return () => ipcRenderer.removeListener('player:state-changed', wrappedListener)
    }
  },
  library: {
    scan: (rootPath) => ipcRenderer.invoke('library:scan', rootPath),
    getScanStatus: (rootPath) => ipcRenderer.invoke('library:get-scan-status', rootPath),
    listTracks: () => ipcRenderer.invoke('library:list-tracks'),
    onScanProgress: (listener) => {
      const wrappedListener = (_event, payload) => listener(payload)
      ipcRenderer.on('library:scan:progress', wrappedListener)
      return () => ipcRenderer.removeListener('library:scan:progress', wrappedListener)
    },
    onScanBatch: (listener) => {
      const wrappedListener = (_event, payload) => listener(payload)
      ipcRenderer.on('library:scan:batch', wrappedListener)
      return () => ipcRenderer.removeListener('library:scan:batch', wrappedListener)
    },
    onScanComplete: (listener) => {
      const wrappedListener = (_event, payload) => listener(payload)
      ipcRenderer.on('library:scan:complete', wrappedListener)
      return () => ipcRenderer.removeListener('library:scan:complete', wrappedListener)
    },
    onScanError: (listener) => {
      const wrappedListener = (_event, payload) => listener(payload)
      ipcRenderer.on('library:scan:error', wrappedListener)
      return () => ipcRenderer.removeListener('library:scan:error', wrappedListener)
    }
  },
  online: {
    searchSongs: (keyword) => ipcRenderer.invoke('online:search-songs', keyword),
    resolveStreamUrl: (track) => ipcRenderer.invoke('online:resolve-stream-url', track),
    resolveStreamUrlFresh: (track) => ipcRenderer.invoke('online:resolve-stream-url-fresh', track),
    getLyrics: (track) => ipcRenderer.invoke('online:get-lyrics', track),
    retryLyrics: (track) => ipcRenderer.invoke('online:retry-lyrics', track)
  },
  download: {
    start: (track) => ipcRenderer.invoke('download:start', track),
    status: (trackKey) => ipcRenderer.invoke('download:status', trackKey),
    cancel: (jobId) => ipcRenderer.invoke('download:cancel', jobId)
  },
  favorites: {
    list: () => ipcRenderer.invoke('favorites:list'),
    save: (track) => ipcRenderer.invoke('favorites:save', track),
    remove: (trackId) => ipcRenderer.invoke('favorites:remove', trackId),
    toggle: (track) => ipcRenderer.invoke('favorites:toggle', track)
  },
  cache: {
    getStats: () => ipcRenderer.invoke('cache:get-stats'),
    clear: (group) => ipcRenderer.invoke('cache:clear', group),
    clearAll: () => ipcRenderer.invoke('cache:clear-all')
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    save: (settings) => ipcRenderer.invoke('settings:save', settings),
    reset: () => ipcRenderer.invoke('settings:reset')
  },
  app: {
    restart: () => ipcRenderer.invoke('app:restart')
  },
  window: {
    show: () => ipcRenderer.invoke('window:show'),
    hide: () => ipcRenderer.invoke('window:hide'),
    toggle: () => ipcRenderer.invoke('window:toggle')
  }
})
