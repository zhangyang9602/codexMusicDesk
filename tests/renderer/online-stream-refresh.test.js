const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function loadPlayerStoreModule() {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/stores/playerStore.js')).href
  return import(moduleUrl)
}

test('online playback failure triggers one forced stream refresh before surfacing an error', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  const { usePlayerStore } = await loadPlayerStoreModule()

  let normalResolveCalls = 0
  let freshResolveCalls = 0

  global.window = {
    api: {
      player: {
        getState: async () => ({}),
        play: async (track) => ({
          currentTrack: track,
          currentIndex: 0,
          queue: [track],
          isPlaying: true,
          volume: 0.8,
          position: 0,
          duration: 0
        }),
        pause: async () => ({
          currentTrack: null,
          currentIndex: -1,
          queue: [],
          isPlaying: false,
          volume: 0.8,
          position: 0,
          duration: 0
        })
      },
      online: {
        searchSongs: async () => [],
        resolveStreamUrl: async () => {
          normalResolveCalls += 1
          return {
            url: 'https://cached.example/song.mp3',
            expiresAt: null,
            sourceEndpoint: 'https://cached.example/song/url'
          }
        },
        resolveStreamUrlFresh: async () => {
          freshResolveCalls += 1
          return {
            url: 'https://fresh.example/song.mp3',
            expiresAt: null,
            sourceEndpoint: 'https://fresh.example/song/url'
          }
        },
        getLyrics: async () => ({ status: 'missing', content: '', errorMessage: '' }),
        retryLyrics: async () => ({ status: 'missing', content: '', errorMessage: '' })
      }
    }
  }

  setActivePinia(createPinia())
  const store = usePlayerStore()

  await store.play({
    id: 'netease:1',
    sourceType: 'netease',
    sourceTrackId: '1',
    title: 'Song',
    artist: 'Artist',
    streamUrl: ''
  })

  const refreshed = await store.refreshCurrentOnlineStream()

  assert.equal(normalResolveCalls, 1)
  assert.equal(freshResolveCalls, 1)
  assert.equal(refreshed, true)
  assert.equal(store.currentTrack.streamUrl, 'https://fresh.example/song.mp3')

  delete global.window
})
