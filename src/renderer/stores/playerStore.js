import { defineStore } from 'pinia'
import { useFavoritesStore } from './favoritesStore.js'

const MAX_RECENT_TRACKS = 12
const ONLINE_PLAYBACK_ERROR = '当前歌曲暂不可播放，请稍后重试'

function serializeTrack(track = {}) {
  return {
    id: track.id || '',
    sourceType: track.sourceType || track.source || 'local',
    source: track.source || track.sourceType || 'local',
    sourceTrackId: track.sourceTrackId || '',
    extension: track.extension || '',
    path: track.path || '',
    fileName: track.fileName || '',
    fileSize: Number.isFinite(track.fileSize) ? track.fileSize : 0,
    mtimeMs: Number.isFinite(track.mtimeMs) ? track.mtimeMs : 0,
    contentHash: track.contentHash || '',
    lastParsedAt: track.lastParsedAt || '',
    title: track.title || '',
    artist: track.artist || '',
    album: track.album || '',
    albumArtist: track.albumArtist || '',
    composer: track.composer || '',
    genre: Array.isArray(track.genre) ? [...track.genre] : [],
    year: Number.isInteger(track.year) ? track.year : null,
    trackNumber: Number.isInteger(track.trackNumber) ? track.trackNumber : null,
    discNumber: Number.isInteger(track.discNumber) ? track.discNumber : null,
    duration: Number.isFinite(track.duration) ? track.duration : 0,
    bitrate: Number.isFinite(track.bitrate) ? track.bitrate : null,
    sampleRate: Number.isFinite(track.sampleRate) ? track.sampleRate : null,
    lyrics: track.lyrics || '',
    lyricsStatus: track.lyricsStatus || 'idle',
    lyricsError: track.lyricsError || '',
    lyricsAlignment: track.lyricsAlignment || null,
    downloadStatus: track.downloadStatus || 'idle',
    downloadError: track.downloadError || '',
    downloadPath: track.downloadPath || '',
    comment: track.comment || '',
    coverArtType: track.coverArtType || '',
    coverArtHash: track.coverArtHash || '',
    coverArtPath: track.coverArtPath || '',
    coverArtUrl: track.coverArtUrl || '',
    streamUrl: track.streamUrl || '',
    streamUrlExpiresAt: track.streamUrlExpiresAt || null
  }
}

function serializeLyricsRequestTrack(track = {}, options = {}) {
  const requestTrack = serializeTrack(track)
  return {
    ...requestTrack,
    lyricsAlignment: null,
    includeAlignment: Boolean(options.includeAlignment)
  }
}

function serializeQueue(queue = []) {
  return Array.isArray(queue) ? queue.map((track) => serializeTrack(track)) : []
}

function mergeRecentTracks(recentTracks, currentTrack) {
  if (!currentTrack?.id) return recentTracks

  const nextRecentTracks = [serializeTrack(currentTrack)]
  for (const track of recentTracks) {
    if (track.id === currentTrack.id) continue
    nextRecentTracks.push(track)
    if (nextRecentTracks.length >= MAX_RECENT_TRACKS) break
  }
  return nextRecentTracks
}

function mergeTrackState(previousTrack, nextTrack) {
  if (!previousTrack || !nextTrack || previousTrack.id !== nextTrack.id) {
    return nextTrack
  }

  return {
    ...previousTrack,
    ...nextTrack,
    lyrics: nextTrack.lyrics || previousTrack.lyrics || '',
    lyricsStatus:
      nextTrack.lyricsStatus && nextTrack.lyricsStatus !== 'idle'
        ? nextTrack.lyricsStatus
        : previousTrack.lyricsStatus || 'idle',
    lyricsError: nextTrack.lyricsError || previousTrack.lyricsError || '',
    lyricsAlignment: nextTrack.lyricsAlignment || previousTrack.lyricsAlignment || null,
    downloadStatus:
      nextTrack.downloadStatus && nextTrack.downloadStatus !== 'idle'
        ? nextTrack.downloadStatus
        : previousTrack.downloadStatus || 'idle',
    downloadError: nextTrack.downloadError || previousTrack.downloadError || '',
    downloadPath: nextTrack.downloadPath || previousTrack.downloadPath || '',
    streamUrl: nextTrack.streamUrl || previousTrack.streamUrl || '',
    streamUrlExpiresAt: nextTrack.streamUrlExpiresAt || previousTrack.streamUrlExpiresAt || null
  }
}

async function hydrateLyrics(track, retry = false, options = {}) {
  if (!track) return track

  const nextTrack = serializeTrack(track)
  const requestTrack = serializeLyricsRequestTrack(nextTrack, options)

  if (!retry && nextTrack.lyrics) {
    const alignment = options.includeAlignment
      ? (await window.api.online.getLyrics(requestTrack))?.alignment || nextTrack.lyricsAlignment || null
      : nextTrack.lyricsAlignment || null
    return {
      ...nextTrack,
      lyricsStatus: nextTrack.lyricsStatus || 'ready',
      lyricsError: '',
      lyricsAlignment: alignment
    }
  }

  const lyricResult = retry
    ? await window.api.online.retryLyrics(requestTrack)
    : await window.api.online.getLyrics(requestTrack)

  return {
    ...nextTrack,
    lyrics: lyricResult?.content || nextTrack.lyrics || '',
    lyricsStatus: lyricResult?.status || 'missing',
    lyricsError: lyricResult?.errorMessage || '',
    lyricsAlignment: lyricResult?.alignment || nextTrack.lyricsAlignment || null
  }
}

async function hydrateOnlineTrack(track, options = {}) {
  const nextTrack = serializeTrack(track)
  if (nextTrack.sourceType !== 'netease') {
    return options.includeLyrics
      ? hydrateLyrics(nextTrack, false, { includeAlignment: Boolean(options.includeAlignment) })
      : nextTrack
  }

  if (!nextTrack.streamUrl && nextTrack.sourceTrackId) {
    const stream = await window.api.online.resolveStreamUrl(nextTrack)
    nextTrack.streamUrl = stream?.url || ''
    nextTrack.streamUrlExpiresAt = stream?.expiresAt || null
  }

  return hydrateLyrics(nextTrack, false, { includeAlignment: Boolean(options.includeAlignment) })
}

async function persistVolumeIfEnabled(volume) {
  if (!window.api?.settings?.get || !window.api?.settings?.save) return

  try {
    const settings = await window.api.settings.get()
    if (settings?.rememberVolume) {
      await window.api.settings.save({ volume })
    }
  } catch (_error) {
    // Settings persistence is best-effort.
  }
}

async function hydrateCurrentTrackInSnapshot(snapshot = {}, options = {}) {
  if (!snapshot.currentTrack) return snapshot

  const currentTrack = await hydrateOnlineTrack(snapshot.currentTrack, options)
  return {
    ...snapshot,
    currentTrack,
    queue: Array.isArray(snapshot.queue)
      ? snapshot.queue.map((track, index) =>
          index === snapshot.currentIndex || track.id === currentTrack.id ? currentTrack : track
        )
      : []
  }
}

export const usePlayerStore = defineStore('player', {
  state: () => ({
    isPlaying: false,
    currentTrack: null,
    currentIndex: -1,
    queue: [],
    recentTracks: [],
    lyricsPanelTrack: null,
    playbackError: '',
    volume: 0.8,
    position: 0,
    duration: 0,
    playbackRevision: 0,
    seekRevision: 0
  }),
  getters: {
    hasRecentTracks(state) {
      return state.recentTracks.length > 0
    }
  },
  actions: {
    setPlaybackError(message) {
      this.playbackError = message || ''
    },
    clearPlaybackError() {
      this.playbackError = ''
    },
    applyState(snapshot = {}) {
      const nextRevision = Number.isInteger(snapshot.playbackRevision) ? snapshot.playbackRevision : this.playbackRevision
      if (nextRevision < this.playbackRevision) return
      const nextSeekRevision = Number.isInteger(snapshot.seekRevision) ? snapshot.seekRevision : this.seekRevision

      this.isPlaying = Boolean(snapshot.isPlaying)
      const previousTrackId = this.currentTrack?.id || ''
      const nextCurrentTrack = snapshot.currentTrack ? serializeTrack(snapshot.currentTrack) : null
      this.currentTrack = mergeTrackState(this.currentTrack, nextCurrentTrack)
      const currentTrackChanged = Boolean(previousTrackId && this.currentTrack?.id && previousTrackId !== this.currentTrack.id)
      if (currentTrackChanged) {
        this.lyricsPanelTrack = this.currentTrack
      } else if (!this.lyricsPanelTrack && this.currentTrack) {
        this.lyricsPanelTrack = this.currentTrack
      } else if (this.lyricsPanelTrack && this.currentTrack?.id === this.lyricsPanelTrack.id) {
        this.lyricsPanelTrack = this.currentTrack
      }
      this.currentIndex = Number.isInteger(snapshot.currentIndex) ? snapshot.currentIndex : -1
      this.queue = Array.isArray(snapshot.queue)
        ? snapshot.queue.map((track, index) =>
            index === this.currentIndex ? mergeTrackState(this.queue[index], serializeTrack(track)) : serializeTrack(track)
          )
        : []
      this.volume = typeof snapshot.volume === 'number' ? snapshot.volume : 0.8
      this.position = currentTrackChanged ? 0 : typeof snapshot.position === 'number' ? snapshot.position : 0
      this.duration = currentTrackChanged ? 0 : typeof snapshot.duration === 'number' ? snapshot.duration : 0
      this.playbackRevision = nextRevision
      this.seekRevision = nextSeekRevision
      this.recentTracks = mergeRecentTracks(this.recentTracks, this.currentTrack)
    },
    async hydrate() {
      const snapshot = await window.api.player.getState()
      this.applyState(snapshot)
    },
    subscribeToPlayer() {
      if (this._unsubscribe) return
      this._unsubscribe = window.api.player.onStateChanged(async (snapshot) => {
        try {
          const shouldHydrate =
            snapshot.currentTrack?.id &&
            snapshot.currentTrack.id !== this.currentTrack?.id &&
            (!snapshot.currentTrack.streamUrl ||
              snapshot.currentTrack.sourceType === 'netease' ||
              (this.lyricsPanelTrack && !snapshot.currentTrack.lyrics))
          const hydratedSnapshot = shouldHydrate
            ? await hydrateCurrentTrackInSnapshot(snapshot, {
                includeLyrics: Boolean(this.lyricsPanelTrack),
                includeAlignment: Boolean(this.lyricsPanelTrack)
              })
            : snapshot
          this.clearPlaybackError()
          this.applyState(hydratedSnapshot)
        } catch (_error) {
          this.applyState(snapshot)
          this.setPlaybackError(ONLINE_PLAYBACK_ERROR)
        }
      })
    },
    async loadQueue(queue, startIndex = 0) {
      try {
        const normalizedQueue = await Promise.all(
          serializeQueue(queue).map((track, index) =>
            index === startIndex
              ? hydrateOnlineTrack(track, {
                  includeLyrics: Boolean(this.lyricsPanelTrack),
                  includeAlignment: Boolean(this.lyricsPanelTrack)
                })
              : track
          )
        )
        const snapshot = await window.api.player.loadQueue(normalizedQueue, startIndex)
        this.clearPlaybackError()
        this.applyState(snapshot)
        return true
      } catch (_error) {
        this.setPlaybackError(ONLINE_PLAYBACK_ERROR)
        return false
      }
    },
    async play(track) {
      try {
        const normalizedTrack = track
          ? await hydrateOnlineTrack(track, {
              includeLyrics: Boolean(this.lyricsPanelTrack),
              includeAlignment: Boolean(this.lyricsPanelTrack)
            })
          : null
        const snapshot = await window.api.player.play(normalizedTrack)
        this.clearPlaybackError()
        this.applyState(snapshot)
        return true
      } catch (_error) {
        this.isPlaying = false
        this.setPlaybackError(ONLINE_PLAYBACK_ERROR)
        return false
      }
    },
    async refreshCurrentOnlineStream() {
      if (!this.currentTrack || this.currentTrack.sourceType !== 'netease') return false

      try {
        const stream = await window.api.online.resolveStreamUrlFresh(this.currentTrack)
        const nextTrack = {
          ...this.currentTrack,
          streamUrl: stream?.url || '',
          streamUrlExpiresAt: stream?.expiresAt || null
        }
        this.currentTrack = serializeTrack(nextTrack)
        this.queue = this.queue.map((track, index) =>
          index === this.currentIndex ? serializeTrack(nextTrack) : track
        )
        this.clearPlaybackError()
        return true
      } catch (_error) {
        this.setPlaybackError(ONLINE_PLAYBACK_ERROR)
        return false
      }
    },
    async playQueueIndex(index) {
      if (!Number.isInteger(index) || index < 0 || index >= this.queue.length) return false
      const snapshot = await window.api.player.playQueueIndex(index)
      try {
        const hydratedSnapshot = await hydrateCurrentTrackInSnapshot(snapshot, {
          includeLyrics: Boolean(this.lyricsPanelTrack),
          includeAlignment: Boolean(this.lyricsPanelTrack)
        })
        this.clearPlaybackError()
        this.applyState(hydratedSnapshot)
        return true
      } catch (_error) {
        this.applyState(snapshot)
        this.setPlaybackError(ONLINE_PLAYBACK_ERROR)
        return false
      }
    },
    async removeQueueIndex(index) {
      if (!Number.isInteger(index) || index < 0 || index >= this.queue.length) return false
      const snapshot = await window.api.player.removeQueueIndex(index)
      try {
        const hydratedSnapshot = await hydrateCurrentTrackInSnapshot(snapshot, {
          includeLyrics: Boolean(this.lyricsPanelTrack),
          includeAlignment: Boolean(this.lyricsPanelTrack)
        })
        this.clearPlaybackError()
        this.applyState(hydratedSnapshot)
        return true
      } catch (_error) {
        this.applyState(snapshot)
        this.setPlaybackError(ONLINE_PLAYBACK_ERROR)
        return false
      }
    },
    async moveQueueIndexToNext(index) {
      if (!Number.isInteger(index) || index < 0 || index >= this.queue.length) return false
      const snapshot = await window.api.player.moveQueueIndexToNext(index)
      this.applyState(snapshot)
      return true
    },
    async clearQueue() {
      const snapshot = await window.api.player.clearQueue()
      this.applyState(snapshot)
      return true
    },
    async playRecentTrack(trackId) {
      const track = this.recentTracks.find((item) => item.id === trackId)
      if (!track) return false
      return this.play(track)
    },
    async retryLyrics() {
      if (!this.currentTrack) return
      const favoritesStore = useFavoritesStore()
      const nextTrack = await hydrateLyrics(this.currentTrack, true, {
        includeAlignment: Boolean(this.lyricsPanelTrack)
      })
      this.currentTrack = nextTrack
      this.lyricsPanelTrack = nextTrack
      this.queue = this.queue.map((track, index) =>
        index === this.currentIndex ? serializeTrack(nextTrack) : track
      )
      this.recentTracks = mergeRecentTracks(this.recentTracks, nextTrack)
      favoritesStore.mergeTrackSnapshot(nextTrack)
    },
    async showLyricsForTrack(track) {
      if (!track) return null
      const favoritesStore = useFavoritesStore()
      const selectedTrack = serializeTrack(track)
      if (selectedTrack.lyrics) {
        const readyTrack = serializeTrack({
          ...selectedTrack,
          lyricsStatus: selectedTrack.lyricsStatus || 'ready',
          lyricsError: ''
        })
        const hydratedTrack = await hydrateLyrics(readyTrack, false, { includeAlignment: true })
        this.lyricsPanelTrack = hydratedTrack
        return hydratedTrack
      }

      this.lyricsPanelTrack = serializeTrack({
        ...selectedTrack,
        lyricsStatus: 'loading',
        lyricsError: ''
      })

      const nextTrack = serializeTrack(await hydrateLyrics(selectedTrack, true, { includeAlignment: true }))
      this.lyricsPanelTrack = nextTrack

      if (this.currentTrack?.id === nextTrack.id) {
        this.currentTrack = nextTrack
        this.queue = this.queue.map((queueTrack, index) =>
          index === this.currentIndex || queueTrack.id === nextTrack.id ? nextTrack : queueTrack
        )
        this.recentTracks = mergeRecentTracks(this.recentTracks, nextTrack)
      }

      favoritesStore.mergeTrackSnapshot(nextTrack)

      return nextTrack
    },
    async pause() {
      const snapshot = await window.api.player.pause()
      this.applyState(snapshot)
    },
    async toggle() {
      const snapshot = await window.api.player.toggle()
      this.applyState(snapshot)
    },
    async next() {
      const snapshot = await window.api.player.next()
      try {
        const hydratedSnapshot = await hydrateCurrentTrackInSnapshot(snapshot, {
          includeLyrics: Boolean(this.lyricsPanelTrack),
          includeAlignment: Boolean(this.lyricsPanelTrack)
        })
        this.clearPlaybackError()
        this.applyState(hydratedSnapshot)
        return true
      } catch (_error) {
        this.applyState(snapshot)
        this.setPlaybackError(ONLINE_PLAYBACK_ERROR)
        return false
      }
    },
    async prev() {
      const snapshot = await window.api.player.prev()
      try {
        const hydratedSnapshot = await hydrateCurrentTrackInSnapshot(snapshot, {
          includeLyrics: Boolean(this.lyricsPanelTrack),
          includeAlignment: Boolean(this.lyricsPanelTrack)
        })
        this.clearPlaybackError()
        this.applyState(hydratedSnapshot)
        return true
      } catch (_error) {
        this.applyState(snapshot)
        this.setPlaybackError(ONLINE_PLAYBACK_ERROR)
        return false
      }
    },
    async seek(position) {
      const snapshot = await window.api.player.seek(position)
      this.applyState(snapshot)
    },
    async setVolume(volume) {
      const snapshot = await window.api.player.setVolume(volume)
      this.applyState(snapshot)
      await persistVolumeIfEnabled(this.volume)
    },
    async syncProgress(position, duration, trackId = this.currentTrack?.id || '') {
      const snapshot = await window.api.player.syncProgress({ position, duration, trackId })
      this.applyState(snapshot)
    },
    async completeTrack() {
      const snapshot = await window.api.player.completeTrack()
      try {
        const hydratedSnapshot = await hydrateCurrentTrackInSnapshot(snapshot, {
          includeLyrics: Boolean(this.lyricsPanelTrack),
          includeAlignment: Boolean(this.lyricsPanelTrack)
        })
        this.clearPlaybackError()
        this.applyState(hydratedSnapshot)
        return true
      } catch (_error) {
        this.applyState(snapshot)
        this.setPlaybackError(ONLINE_PLAYBACK_ERROR)
        return false
      }
    },
    async downloadTrack(track) {
      const favoritesStore = useFavoritesStore()
      const targetTrack = track ? serializeTrack(track) : this.currentTrack
      if (!targetTrack || !window.api?.download?.start) return null

      const result = await window.api.download.start(targetTrack)
      const nextDownloadState = serializeTrack({
        ...targetTrack,
        downloadStatus: result?.status || 'failed',
        downloadError: result?.errorMessage || '',
        downloadPath: result?.downloadPath || targetTrack.downloadPath || ''
      })

      const updateTrackedTrack = (previousTrack) =>
        previousTrack?.id === targetTrack.id ? mergeTrackState(previousTrack, nextDownloadState) : previousTrack

      this.currentTrack = updateTrackedTrack(this.currentTrack)
      this.lyricsPanelTrack = updateTrackedTrack(this.lyricsPanelTrack)
      this.queue = this.queue.map((queueTrack) => updateTrackedTrack(queueTrack))
      this.recentTracks = this.recentTracks.map((recentTrack) => updateTrackedTrack(recentTrack))
      favoritesStore.mergeTrackSnapshot(nextDownloadState)

      return result
    },
    async downloadCurrentTrack() {
      return this.downloadTrack(this.currentTrack)
    }
  }
})
