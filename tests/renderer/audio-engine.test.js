const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function loadAudioEngineModule() {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/services/audioEngine.js')).href
  return import(moduleUrl)
}

class FakeAudio {
  constructor() {
    this.currentTime = 88
    this.duration = 210
    this.volume = 0.8
    this.paused = true
    this.src = ''
    this.listeners = new Map()
    this.playCalls = 0
    this.failNextPlay = false
  }

  addEventListener(name, listener) {
    this.listeners.set(name, listener)
  }

  dispatch(name) {
    return this.listeners.get(name)?.()
  }

  load() {}

  pause() {
    this.paused = true
  }

  async play() {
    this.playCalls += 1
    if (this.failNextPlay) {
      this.failNextPlay = false
      const error = new Error('The play() request was interrupted by a new load request.')
      error.name = 'AbortError'
      throw error
    }
    this.paused = false
  }

  removeAttribute(name) {
    if (name === 'src') this.src = ''
  }
}

test('audio engine resets progress before syncing metadata for a newly loaded track', async () => {
  const { createAudioEngine } = await loadAudioEngineModule()
  const audio = new FakeAudio()
  const progressUpdates = []
  let subscriber = null

  global.Audio = function Audio() {
    return audio
  }

  const store = {
    volume: 0.8,
    syncProgress: async (position, duration) => {
      progressUpdates.push({ position, duration })
    },
    completeTrack: async () => {},
    refreshCurrentOnlineStream: async () => false,
    pause: async () => {},
    $subscribe: (listener) => {
      subscriber = listener
    }
  }

  createAudioEngine(store)

  await subscriber(null, {
    currentTrack: {
      id: 'track-2',
      sourceType: 'local',
      path: 'C:\\Music\\second.mp3'
    },
    volume: 0.8,
    position: 0,
    duration: 0,
    isPlaying: true
  })
  audio.dispatch('loadedmetadata')

  assert.equal(audio.currentTime, 0)
  assert.deepEqual(progressUpdates.at(-1), { position: 0, duration: 210 })

  delete global.Audio
})

test('audio engine retries autoplay when track-switch play is interrupted by loading', async () => {
  const { createAudioEngine } = await loadAudioEngineModule()
  const audio = new FakeAudio()
  let subscriber = null
  let pauseCalls = 0

  global.Audio = function Audio() {
    return audio
  }

  const store = {
    currentTrack: null,
    isPlaying: false,
    volume: 0.8,
    syncProgress: async () => {},
    completeTrack: async () => {},
    refreshCurrentOnlineStream: async () => false,
    pause: async () => {
      pauseCalls += 1
    },
    $subscribe: (listener) => {
      subscriber = async (_mutation, state) => {
        store.currentTrack = state.currentTrack
        store.isPlaying = state.isPlaying
        store.volume = state.volume
        await listener(_mutation, state)
      }
    }
  }

  createAudioEngine(store)

  audio.failNextPlay = true
  await subscriber(null, {
    currentTrack: {
      id: 'track-2',
      sourceType: 'local',
      path: 'C:\\Music\\second.mp3'
    },
    volume: 0.8,
    position: 0,
    duration: 0,
    isPlaying: true
  })
  await audio.dispatch('canplay')

  assert.equal(pauseCalls, 0)
  assert.equal(audio.playCalls, 2)
  assert.equal(audio.paused, false)

  delete global.Audio
})

test('audio engine keeps playing during progress sync snapshots', async () => {
  const { createAudioEngine } = await loadAudioEngineModule()
  const audio = new FakeAudio()
  let subscriber = null

  global.Audio = function Audio() {
    return audio
  }

  const store = {
    currentTrack: null,
    isPlaying: false,
    volume: 0.8,
    syncProgress: async () => {},
    completeTrack: async () => {},
    refreshCurrentOnlineStream: async () => false,
    pause: async () => {},
    $subscribe: (listener) => {
      subscriber = listener
    }
  }

  createAudioEngine(store)

  const playingState = {
    currentTrack: {
      id: 'track-1',
      sourceType: 'local',
      path: 'C:\\Music\\first.mp3'
    },
    volume: 0.8,
    position: 0,
    duration: 180,
    isPlaying: true
  }

  await subscriber(null, playingState)
  audio.currentTime = 12
  await subscriber(null, {
    ...playingState,
    position: 12,
    duration: 180
  })

  assert.equal(audio.paused, false)
  assert.equal(audio.playCalls, 1)

  delete global.Audio
})

test('audio engine does not rewind playing audio from delayed progress snapshots', async () => {
  const { createAudioEngine } = await loadAudioEngineModule()
  const audio = new FakeAudio()
  let subscriber = null

  global.Audio = function Audio() {
    return audio
  }

  const store = {
    currentTrack: null,
    isPlaying: false,
    volume: 0.8,
    syncProgress: async () => {},
    completeTrack: async () => {},
    refreshCurrentOnlineStream: async () => false,
    pause: async () => {},
    $subscribe: (listener) => {
      subscriber = listener
    }
  }

  createAudioEngine(store)

  const playingState = {
    currentTrack: {
      id: 'track-1',
      sourceType: 'local',
      path: 'C:\\Music\\first.mp3'
    },
    volume: 0.8,
    position: 0,
    duration: 180,
    isPlaying: true,
    seekRevision: 0
  }

  await subscriber(null, playingState)
  audio.currentTime = 179
  await subscriber(null, {
    ...playingState,
    position: 176,
    duration: 180
  })

  assert.equal(audio.currentTime, 179)
  assert.equal(audio.paused, false)

  delete global.Audio
})

test('audio engine applies explicit seek revisions while playing', async () => {
  const { createAudioEngine } = await loadAudioEngineModule()
  const audio = new FakeAudio()
  let subscriber = null

  global.Audio = function Audio() {
    return audio
  }

  const store = {
    currentTrack: null,
    isPlaying: false,
    volume: 0.8,
    syncProgress: async () => {},
    completeTrack: async () => {},
    refreshCurrentOnlineStream: async () => false,
    pause: async () => {},
    $subscribe: (listener) => {
      subscriber = listener
    }
  }

  createAudioEngine(store)

  const playingState = {
    currentTrack: {
      id: 'track-1',
      sourceType: 'local',
      path: 'C:\\Music\\first.mp3'
    },
    volume: 0.8,
    position: 10,
    duration: 180,
    isPlaying: true,
    seekRevision: 0
  }

  await subscriber(null, playingState)
  audio.currentTime = 12
  await subscriber(null, {
    ...playingState,
    position: 72,
    seekRevision: 1
  })

  assert.equal(audio.currentTime, 72)
  assert.equal(audio.paused, false)

  delete global.Audio
})

test('audio engine starts the next track after the current track ends', async () => {
  const { createAudioEngine } = await loadAudioEngineModule()
  const audio = new FakeAudio()
  let subscriber = null

  global.Audio = function Audio() {
    return audio
  }

  const store = {
    volume: 0.8,
    syncProgress: async () => {},
    completeTrack: async () => {
      await subscriber(null, {
        currentTrack: {
          id: 'track-2',
          sourceType: 'local',
          path: 'C:\\Music\\second.mp3'
        },
        volume: 0.8,
        position: 0,
        duration: 0,
        isPlaying: true
      })
    },
    refreshCurrentOnlineStream: async () => false,
    pause: async () => {},
    $subscribe: (listener) => {
      subscriber = listener
    }
  }

  createAudioEngine(store)

  await subscriber(null, {
    currentTrack: {
      id: 'track-1',
      sourceType: 'local',
      path: 'C:\\Music\\first.mp3'
    },
    volume: 0.8,
    position: 0,
    duration: 0,
    isPlaying: true
  })

  await audio.dispatch('ended')

  assert.match(audio.src, /second\.mp3$/)
  assert.equal(audio.playCalls, 2)

  delete global.Audio
})

test('audio engine starts the next track after completeTrack mutates store state', async () => {
  const { createAudioEngine } = await loadAudioEngineModule()
  const audio = new FakeAudio()
  let subscriber = null

  global.Audio = function Audio() {
    return audio
  }

  const store = {
    currentTrack: {
      id: 'track-1',
      sourceType: 'local',
      path: 'C:\\Music\\first.mp3'
    },
    isPlaying: true,
    volume: 0.8,
    position: 0,
    duration: 0,
    syncProgress: async () => {},
    completeTrack: async () => {
      store.currentTrack = {
        id: 'track-2',
        sourceType: 'local',
        path: 'C:\\Music\\second.mp3'
      }
      store.isPlaying = true
      store.position = 0
      store.duration = 0
      return true
    },
    refreshCurrentOnlineStream: async () => false,
    pause: async () => {},
    $subscribe: (listener) => {
      subscriber = listener
    }
  }

  createAudioEngine(store)

  await subscriber(null, {
    currentTrack: store.currentTrack,
    volume: 0.8,
    position: 0,
    duration: 0,
    isPlaying: true
  })

  await audio.dispatch('ended')

  assert.match(audio.src, /second\.mp3$/)
  assert.equal(audio.playCalls, 2)
  assert.equal(audio.paused, false)

  delete global.Audio
})

test('audio engine includes the loaded track id when syncing progress', async () => {
  const { createAudioEngine } = await loadAudioEngineModule()
  const audio = new FakeAudio()
  const progressUpdates = []
  let subscriber = null

  global.Audio = function Audio() {
    return audio
  }

  const store = {
    currentTrack: null,
    isPlaying: false,
    volume: 0.8,
    syncProgress: async (position, duration, trackId) => {
      progressUpdates.push({ position, duration, trackId })
    },
    completeTrack: async () => {},
    refreshCurrentOnlineStream: async () => false,
    pause: async () => {},
    $subscribe: (listener) => {
      subscriber = listener
    }
  }

  createAudioEngine(store)

  await subscriber(null, {
    currentTrack: {
      id: 'track-1',
      sourceType: 'local',
      path: 'C:\\Music\\first.mp3'
    },
    volume: 0.8,
    position: 0,
    duration: 0,
    isPlaying: true
  })
  audio.currentTime = 13
  audio.duration = 180
  await audio.dispatch('timeupdate')

  assert.deepEqual(progressUpdates.at(-1), {
    position: 13,
    duration: 180,
    trackId: 'track-1'
  })

  delete global.Audio
})
