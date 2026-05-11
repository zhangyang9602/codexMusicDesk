import { defineStore } from 'pinia'

function getDirectoryPath(filePath) {
  if (!filePath) return ''
  const normalizedPath = filePath.replace(/\\/g, '/')
  const lastSlashIndex = normalizedPath.lastIndexOf('/')
  if (lastSlashIndex <= 0) return filePath
  return filePath.slice(0, lastSlashIndex)
}

function sortTracks(tracks) {
  return [...tracks].sort((left, right) => {
    const leftKey = [
      left.artist || '',
      left.album || '',
      String(left.discNumber || 0).padStart(3, '0'),
      String(left.trackNumber || 0).padStart(3, '0'),
      left.title || ''
    ].join('\u0000')
    const rightKey = [
      right.artist || '',
      right.album || '',
      String(right.discNumber || 0).padStart(3, '0'),
      String(right.trackNumber || 0).padStart(3, '0'),
      right.title || ''
    ].join('\u0000')

    return leftKey.localeCompare(rightKey)
  })
}

export const useLibraryStore = defineStore('library', {
  state: () => ({
    rootPath: '',
    tracks: [],
    isLoading: false,
    error: '',
    scanErrors: [],
    scanSummary: null,
    scanProgress: null
  }),
  getters: {
    hasTracks(state) {
      return state.tracks.length > 0
    }
  },
  actions: {
    setRootPath(value) {
      this.rootPath = value
    },
    mergeTracks(nextTracks = []) {
      const tracksById = new Map(this.tracks.map((track) => [track.id, track]))
      for (const track of nextTracks) {
        tracksById.set(track.id, track)
      }
      this.tracks = sortTracks(Array.from(tracksById.values()))
    },
    subscribeToLibraryScan() {
      if (this._unsubscribeScanEvents) return

      const unsubscribeProgress = window.api.library.onScanProgress((payload) => {
        this.scanProgress = payload
      })
      const unsubscribeBatch = window.api.library.onScanBatch((payload) => {
        this.mergeTracks(payload.tracks)
      })
      const unsubscribeComplete = window.api.library.onScanComplete((payload) => {
        this.scanSummary = payload.summary
        this.scanProgress = null
      })
      const unsubscribeError = window.api.library.onScanError((payload) => {
        this.scanErrors = [...this.scanErrors, payload]
      })

      this._unsubscribeScanEvents = () => {
        unsubscribeProgress()
        unsubscribeBatch()
        unsubscribeComplete()
        unsubscribeError()
      }
    },
    async hydrateFromCache() {
      try {
        const tracks = await window.api.library.listTracks()
        this.tracks = sortTracks(Array.isArray(tracks) ? tracks : [])

        const firstTrack = this.tracks[0]
        if (firstTrack?.path) {
          this.rootPath = getDirectoryPath(firstTrack.path)
          this.scanSummary = await window.api.library.getScanStatus(this.rootPath)
        }
      } catch (_error) {
        // Cache hydration is best-effort; scan flow remains the source of truth.
      }
    },
    async scan(rootPath = this.rootPath) {
      this.subscribeToLibraryScan()
      this.rootPath = rootPath
      this.isLoading = true
      this.error = ''
      this.scanErrors = []
      this.tracks = []
      this.scanSummary = null
      this.scanProgress = null

      try {
        const tracks = await window.api.library.scan(rootPath)
        this.tracks = sortTracks(Array.isArray(tracks) ? tracks : [])
      } catch (error) {
        this.error = error instanceof Error ? error.message : '扫描本地音乐失败'
      } finally {
        this.isLoading = false
      }
    }
  }
})
