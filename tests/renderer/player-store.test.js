const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function loadPlayerStoreModule() {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/stores/playerStore.js')).href
  return import(moduleUrl)
}

test('player store records recent tracks from playback state', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  const { usePlayerStore } = await loadPlayerStoreModule()

  setActivePinia(createPinia())
  const store = usePlayerStore()

  store.applyState({
    currentTrack: { id: 'track-1', title: 'First Song', artist: 'Artist A' },
    queue: [],
    currentIndex: 0,
    isPlaying: true
  })
  store.applyState({
    currentTrack: { id: 'track-2', title: 'Second Song', artist: 'Artist B' },
    queue: [],
    currentIndex: 0,
    isPlaying: true
  })

  assert.deepEqual(
    store.recentTracks.map((track) => track.id),
    ['track-2', 'track-1']
  )
})

test('player store switches lyrics panel track when playback changes songs', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  const { usePlayerStore } = await loadPlayerStoreModule()

  setActivePinia(createPinia())
  const store = usePlayerStore()

  store.applyState({
    currentTrack: { id: 'track-1', title: 'First Song', artist: 'Artist A', lyrics: 'First lyric' },
    queue: [],
    currentIndex: 0,
    isPlaying: true
  })
  store.lyricsPanelTrack = {
    ...store.currentTrack,
    lyrics: 'Pinned first lyric',
    lyricsStatus: 'ready'
  }

  store.applyState({
    currentTrack: { id: 'track-2', title: 'Second Song', artist: 'Artist B', lyrics: 'Second lyric' },
    queue: [],
    currentIndex: 0,
    isPlaying: true
  })

  assert.equal(store.currentTrack.id, 'track-2')
  assert.equal(store.lyricsPanelTrack.id, 'track-2')
  assert.equal(store.lyricsPanelTrack.lyrics, 'Second lyric')
})

test('player store resets progress when playback changes songs even if snapshot is stale', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  const { usePlayerStore } = await loadPlayerStoreModule()

  setActivePinia(createPinia())
  const store = usePlayerStore()

  store.applyState({
    currentTrack: { id: 'track-1', title: 'First Song' },
    queue: [],
    currentIndex: 0,
    isPlaying: true,
    position: 93,
    duration: 240
  })
  store.applyState({
    currentTrack: { id: 'track-2', title: 'Second Song' },
    queue: [],
    currentIndex: 0,
    isPlaying: true,
    position: 93,
    duration: 240
  })

  assert.equal(store.currentTrack.id, 'track-2')
  assert.equal(store.position, 0)
  assert.equal(store.duration, 0)
})

test('player store ignores older playback revisions after a track change', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  const { usePlayerStore } = await loadPlayerStoreModule()

  setActivePinia(createPinia())
  const store = usePlayerStore()

  store.applyState({
    currentTrack: { id: 'track-1', title: 'First Song' },
    queue: [
      { id: 'track-1', title: 'First Song' },
      { id: 'track-2', title: 'Second Song' }
    ],
    currentIndex: 0,
    isPlaying: true,
    position: 170,
    duration: 180,
    playbackRevision: 1
  })

  store.applyState({
    currentTrack: { id: 'track-2', title: 'Second Song' },
    queue: [
      { id: 'track-1', title: 'First Song' },
      { id: 'track-2', title: 'Second Song' }
    ],
    currentIndex: 1,
    isPlaying: true,
    position: 0,
    duration: 0,
    playbackRevision: 2
  })

  store.applyState({
    currentTrack: { id: 'track-1', title: 'First Song' },
    queue: [
      { id: 'track-1', title: 'First Song' },
      { id: 'track-2', title: 'Second Song' }
    ],
    currentIndex: 0,
    isPlaying: true,
    position: 179,
    duration: 180,
    playbackRevision: 1
  })

  assert.equal(store.currentTrack.id, 'track-2')
  assert.equal(store.currentIndex, 1)
  assert.equal(store.position, 0)
})

test('player store can play a selected queue index', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  const { usePlayerStore } = await loadPlayerStoreModule()

  let playedIndex = null
  global.window = {
    api: {
      player: {
        playQueueIndex: async (index) => {
          playedIndex = index
          return {
            currentTrack: { id: 'track-2', title: 'Second Song' },
            currentIndex: 1,
            queue: [
              { id: 'track-1', title: 'First Song' },
              { id: 'track-2', title: 'Second Song' }
            ],
            isPlaying: true,
            volume: 0.8,
            position: 0,
            duration: 0
          }
        }
      }
    }
  }

  setActivePinia(createPinia())
  const store = usePlayerStore()
  store.queue = [
    { id: 'track-1', title: 'First Song' },
    { id: 'track-2', title: 'Second Song' }
  ]

  await store.playQueueIndex(1)

  assert.equal(playedIndex, 1)
  assert.equal(store.currentTrack.id, 'track-2')
  assert.deepEqual(
    store.queue.map((track) => track.id),
    ['track-1', 'track-2']
  )

  delete global.window
})

test('player store manages queue actions through player api', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  const { usePlayerStore } = await loadPlayerStoreModule()

  const calls = []
  global.window = {
    api: {
      player: {
        removeQueueIndex: async (index) => {
          calls.push(['remove', index])
          return {
            currentTrack: { id: 'track-1', title: 'First Song' },
            currentIndex: 0,
            queue: [{ id: 'track-1', title: 'First Song' }],
            isPlaying: true,
            volume: 0.8,
            position: 0,
            duration: 0
          }
        },
        moveQueueIndexToNext: async (index) => {
          calls.push(['next', index])
          return {
            currentTrack: { id: 'track-1', title: 'First Song' },
            currentIndex: 0,
            queue: [
              { id: 'track-1', title: 'First Song' },
              { id: 'track-3', title: 'Third Song' },
              { id: 'track-2', title: 'Second Song' }
            ],
            isPlaying: true,
            volume: 0.8,
            position: 0,
            duration: 0
          }
        },
        clearQueue: async () => {
          calls.push(['clear'])
          return {
            currentTrack: null,
            currentIndex: -1,
            queue: [],
            isPlaying: false,
            volume: 0.8,
            position: 0,
            duration: 0
          }
        }
      }
    }
  }

  setActivePinia(createPinia())
  const store = usePlayerStore()
  store.applyState({
    currentTrack: { id: 'track-1', title: 'First Song' },
    currentIndex: 0,
    queue: [
      { id: 'track-1', title: 'First Song' },
      { id: 'track-2', title: 'Second Song' },
      { id: 'track-3', title: 'Third Song' }
    ],
    isPlaying: true
  })

  await store.moveQueueIndexToNext(2)
  await store.removeQueueIndex(1)
  await store.clearQueue()

  assert.deepEqual(calls, [
    ['next', 2],
    ['remove', 1],
    ['clear']
  ])
  assert.equal(store.currentTrack, null)
  assert.equal(store.currentIndex, -1)
  assert.deepEqual(store.queue, [])

  delete global.window
})

test('player store saves volume when remember volume is enabled', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  const savedPayloads = []

  global.window = {
    api: {
      player: {
        getState: async () => ({}),
        setVolume: async (volume) => ({
          currentTrack: null,
          currentIndex: -1,
          queue: [],
          isPlaying: false,
          volume,
          position: 0,
          duration: 0
        })
      },
      settings: {
        get: async () => ({ rememberVolume: true }),
        save: async (payload) => {
          savedPayloads.push(payload)
          return payload
        }
      }
    }
  }

  setActivePinia(createPinia())
  const { usePlayerStore } = await loadPlayerStoreModule()
  const store = usePlayerStore()

  await store.setVolume(0.66)

  assert.equal(savedPayloads.at(-1).volume, 0.66)

  delete global.window
})
