import { resolveFileUrl } from '../utils/media.js'

export function createAudioEngine(playerStore) {
  const audio = new Audio()
  audio.preload = 'metadata'

  let syncingFromStore = false
  let loadedTrackId = ''
  let attemptedStreamRefreshForTrackId = ''
  let retryPlayAfterLoad = false
  let appliedSeekRevision = 0

  function resolveTrackSource(track) {
    if (!track) return ''
    if (track.sourceType === 'netease' && track.streamUrl) return track.streamUrl
    return resolveFileUrl(track.path)
  }

  function resetAudio() {
    audio.pause()
    loadedTrackId = ''
    attemptedStreamRefreshForTrackId = ''
    audio.removeAttribute('src')
    audio.load()
  }

  async function loadTrack(track) {
    const source = resolveTrackSource(track)
    if (!source) return false

    if (loadedTrackId !== track?.id || audio.src !== source) {
      audio.src = source
      loadedTrackId = track?.id || ''
      audio.load()
      return true
    }

    return false
  }

  async function tryRecoverOnlinePlayback(track) {
    if (!track || track.sourceType !== 'netease') return false
    if (attemptedStreamRefreshForTrackId === track.id) return false
    attemptedStreamRefreshForTrackId = track.id
    return playerStore.refreshCurrentOnlineStream()
  }

  audio.addEventListener('loadedmetadata', () => {
    playerStore.syncProgress(
      Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
      Number.isFinite(audio.duration) ? audio.duration : 0,
      loadedTrackId
    )
  })

  audio.addEventListener('timeupdate', () => {
    if (syncingFromStore) return
    playerStore.syncProgress(
      Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
      Number.isFinite(audio.duration) ? audio.duration : 0,
      loadedTrackId
    )
  })

  async function retryPlay() {
    if (!retryPlayAfterLoad || !playerStore.isPlaying) return
    retryPlayAfterLoad = false

    try {
      await audio.play()
    } catch (_error) {
      await playerStore.pause()
    }
  }

  async function syncAudioState(state) {
    const source = resolveTrackSource(state.currentTrack)
    if (!source) {
      resetAudio()
      return
    }

    if (loadedTrackId !== state.currentTrack?.id) {
      attemptedStreamRefreshForTrackId = ''
    }

    const sourceChanged = await loadTrack(state.currentTrack)
    const nextSeekRevision = Number.isInteger(state.seekRevision) ? state.seekRevision : appliedSeekRevision

    if (Math.abs(audio.volume - state.volume) > 0.001) {
      audio.volume = state.volume
    }

    if (
      (sourceChanged || nextSeekRevision > appliedSeekRevision) &&
      Number.isFinite(state.position) &&
      Math.abs(audio.currentTime - state.position) > 0.75
    ) {
      syncingFromStore = true
      audio.currentTime = state.position
      queueMicrotask(() => {
        syncingFromStore = false
      })
    }
    appliedSeekRevision = nextSeekRevision

    if (state.isPlaying && (audio.paused || sourceChanged)) {
      try {
        await audio.play()
      } catch (error) {
        if (error?.name === 'AbortError') {
          retryPlayAfterLoad = true
          return
        }

        const recovered = await tryRecoverOnlinePlayback(state.currentTrack)
        if (!recovered) {
          await playerStore.pause()
        }
      }
    } else if (!state.isPlaying && !audio.paused) {
      audio.pause()
    }
  }

  audio.addEventListener('ended', async () => {
    const shouldSyncAfterCompletion = await playerStore.completeTrack()
    if (shouldSyncAfterCompletion) {
      await syncAudioState(playerStore)
    }
  })

  audio.addEventListener('canplay', retryPlay)

  playerStore.$subscribe(async (_mutation, state) => {
    await syncAudioState(state)
  })

  return {
    destroy() {
      resetAudio()
    }
  }
}
