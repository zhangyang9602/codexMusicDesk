const fs = require('node:fs/promises')
const path = require('node:path')

function cloneTrack(track) {
  return track ? { ...track } : null
}

function cloneState(state) {
  return {
    ...state,
    currentTrack: cloneTrack(state.currentTrack),
    queue: state.queue.map((track) => ({ ...track }))
  }
}

function normalizeTrack(track) {
  if (!track || typeof track !== 'object') return null
  return { ...track }
}

function normalizeState(rawState = {}, fallbackVolume = 0.8) {
  const queue = Array.isArray(rawState.queue)
    ? rawState.queue.map((track) => normalizeTrack(track)).filter(Boolean)
    : []
  const currentIndex =
    Number.isInteger(rawState.currentIndex) && rawState.currentIndex >= 0 && rawState.currentIndex < queue.length
      ? rawState.currentIndex
      : queue.length > 0
        ? 0
        : -1
  const currentTrack =
    normalizeTrack(rawState.currentTrack) ||
    (currentIndex >= 0 && currentIndex < queue.length ? normalizeTrack(queue[currentIndex]) : null)

  return {
    isPlaying: Boolean(rawState.isPlaying && currentTrack),
    currentTrack,
    currentIndex: currentTrack ? currentIndex : -1,
    queue,
    volume: Math.max(0, Math.min(1, Number.isFinite(rawState.volume) ? rawState.volume : fallbackVolume)),
    position: Number.isFinite(rawState.position) && rawState.position >= 0 ? rawState.position : 0,
    duration: Number.isFinite(rawState.duration) && rawState.duration >= 0 ? rawState.duration : 0,
    playbackRevision: Number.isInteger(rawState.playbackRevision) ? rawState.playbackRevision : 0,
    seekRevision: Number.isInteger(rawState.seekRevision) ? rawState.seekRevision : 0
  }
}

function normalizeHydratedState(rawState = {}, fallbackVolume = 0.8) {
  const nextState = normalizeState(rawState, fallbackVolume)
  return {
    ...nextState,
    isPlaying: false
  }
}

function createPlayerController(options = {}) {
  const listeners = new Set()
  const stateFilePath = options.stateFilePath || ''
  let persistPromise = Promise.resolve()
  const initialVolume = Number.isFinite(options.initialVolume) ? options.initialVolume : 0.8
  const state = normalizeState({}, initialVolume)

  async function persistState() {
    if (!stateFilePath) return

    const snapshot = cloneState(state)
    persistPromise = persistPromise
      .catch(() => {})
      .then(async () => {
        await fs.mkdir(path.dirname(stateFilePath), { recursive: true })
        await fs.writeFile(stateFilePath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8')
      })

    await persistPromise
  }

  function persistStateSoon() {
    void persistState()
  }

  function notify() {
    const snapshot = cloneState(state)
    persistStateSoon()
    listeners.forEach((listener) => listener(snapshot))
    return snapshot
  }

  function setCurrentIndex(index) {
    if (state.queue.length === 0) {
      const previousTrackId = state.currentTrack?.id || ''
      state.currentIndex = -1
      state.currentTrack = null
      state.position = 0
      state.duration = 0
      if (previousTrackId) state.playbackRevision += 1
      if (previousTrackId) state.seekRevision += 1
      return
    }

    const previousTrackId = state.currentTrack?.id || ''
    const normalizedIndex = ((index % state.queue.length) + state.queue.length) % state.queue.length
    state.currentIndex = normalizedIndex
    state.currentTrack = { ...state.queue[normalizedIndex] }
    state.position = 0
    state.duration = 0
    if (previousTrackId !== state.currentTrack.id) {
      state.playbackRevision += 1
      state.seekRevision += 1
    }
  }

  function isLastIndex(index) {
    return state.queue.length > 0 && index >= state.queue.length - 1
  }

  function stopOnCurrentTrack() {
    state.isPlaying = false
    state.position = 0
    state.duration = 0
  }

  function resetPlayback() {
    const previousTrackId = state.currentTrack?.id || ''
    state.isPlaying = false
    state.currentTrack = null
    state.currentIndex = -1
    state.position = 0
    state.duration = 0
    if (previousTrackId) {
      state.playbackRevision += 1
      state.seekRevision += 1
    }
  }

  return {
    async hydrate() {
      if (!stateFilePath) return this.getState()

      try {
        const rawState = JSON.parse(await fs.readFile(stateFilePath, 'utf8'))
        Object.assign(state, normalizeHydratedState(rawState, initialVolume))
      } catch (_error) {
        Object.assign(state, normalizeState({}, initialVolume))
      }

      return this.getState()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getState() {
      return cloneState(state)
    },
    loadQueue(tracks = [], startIndex = 0) {
      state.queue = Array.isArray(tracks) ? tracks.map((track) => ({ ...track })) : []
      state.isPlaying = false
      if (state.queue.length === 0) {
        state.currentIndex = -1
        state.currentTrack = null
        state.position = 0
        state.duration = 0
      } else {
        setCurrentIndex(startIndex)
      }
      return notify()
    },
    play(track) {
      if (track) {
        const trackIndex = state.queue.findIndex((queuedTrack) => queuedTrack.id === track.id)
        if (trackIndex >= 0) {
          setCurrentIndex(trackIndex)
        } else {
          state.queue.push({ ...track })
          setCurrentIndex(state.queue.length - 1)
        }
      } else if (!state.currentTrack && state.queue.length > 0) {
        setCurrentIndex(0)
      }

      state.isPlaying = state.currentTrack !== null
      return notify()
    },
    playQueueIndex(index) {
      if (!Number.isInteger(index) || index < 0 || index >= state.queue.length) {
        return cloneState(state)
      }

      setCurrentIndex(index)
      state.isPlaying = true
      return notify()
    },
    removeQueueIndex(index) {
      if (!Number.isInteger(index) || index < 0 || index >= state.queue.length) {
        return cloneState(state)
      }

      const wasCurrentIndex = index === state.currentIndex
      state.queue.splice(index, 1)

      if (state.queue.length === 0) {
        resetPlayback()
        return notify()
      }

      if (state.currentIndex < 0) {
        return notify()
      }

      if (wasCurrentIndex) {
        setCurrentIndex(Math.min(index, state.queue.length - 1))
        state.isPlaying = true
      } else if (index < state.currentIndex) {
        state.currentIndex -= 1
      }

      return notify()
    },
    moveQueueIndexToNext(index) {
      if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= state.queue.length ||
        state.currentIndex < 0 ||
        index === state.currentIndex
      ) {
        return cloneState(state)
      }

      const [track] = state.queue.splice(index, 1)
      if (index < state.currentIndex) {
        state.currentIndex -= 1
      }

      const insertIndex = Math.min(state.currentIndex + 1, state.queue.length)
      state.queue.splice(insertIndex, 0, track)
      if (index < state.currentIndex + 1) {
        state.currentIndex += 1
      }
      state.currentTrack = { ...state.queue[state.currentIndex] }
      return notify()
    },
    clearQueue() {
      state.queue = []
      resetPlayback()
      return notify()
    },
    pause() {
      state.isPlaying = false
      return notify()
    },
    toggle() {
      if (!state.currentTrack && state.queue.length > 0) {
        setCurrentIndex(0)
      }
      state.isPlaying = !state.isPlaying && state.currentTrack !== null
      return notify()
    },
    next() {
      if (state.queue.length === 0) return cloneState(state)
      if (state.currentIndex < 0) {
        setCurrentIndex(0)
        state.isPlaying = true
        return notify()
      }
      if (isLastIndex(state.currentIndex)) {
        stopOnCurrentTrack()
        return notify()
      }
      setCurrentIndex(state.currentIndex + 1)
      state.isPlaying = true
      return notify()
    },
    prev() {
      if (state.queue.length === 0) return cloneState(state)
      setCurrentIndex(state.currentIndex < 0 ? 0 : state.currentIndex - 1)
      state.isPlaying = true
      return notify()
    },
    seek(position) {
      const maxDuration = state.duration > 0 ? state.duration : Number.POSITIVE_INFINITY
      state.position = Math.max(0, Math.min(maxDuration, Number(position) || 0))
      state.seekRevision += 1
      return notify()
    },
    syncProgress({ position, duration, trackId }) {
      if (trackId && state.currentTrack?.id && trackId !== state.currentTrack.id) {
        return cloneState(state)
      }

      if (typeof duration === 'number' && Number.isFinite(duration) && duration >= 0) {
        state.duration = duration
      }
      if (typeof position === 'number' && Number.isFinite(position) && position >= 0) {
        const maxDuration = state.duration > 0 ? state.duration : Number.POSITIVE_INFINITY
        state.position = Math.min(position, maxDuration)
      }
      return notify()
    },
    completeTrack() {
      if (state.queue.length === 0) return cloneState(state)
      if (state.currentIndex < 0) {
        setCurrentIndex(0)
        state.isPlaying = true
        return notify()
      }
      if (isLastIndex(state.currentIndex)) {
        stopOnCurrentTrack()
        return notify()
      }
      setCurrentIndex(state.currentIndex + 1)
      state.isPlaying = true
      return notify()
    },
    setVolume(volume) {
      state.volume = Math.max(0, Math.min(1, Number(volume)))
      return notify()
    }
  }
}

module.exports = { createPlayerController }
