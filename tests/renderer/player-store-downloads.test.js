const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function loadPlayerStoreModule() {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/stores/playerStore.js')).href
  return import(moduleUrl)
}

test('player store marks the current track as downloaded', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  const startedTracks = []

  global.window = {
    api: {
      player: { getState: async () => ({}) },
      online: {
        resolveStreamUrl: async () => ({ url: 'https://media.example/song.mp3' }),
        getLyrics: async () => ({ status: 'ready', content: '', errorMessage: '' }),
        retryLyrics: async () => ({ status: 'ready', content: '', errorMessage: '' })
      },
      download: {
        start: async (track) => {
          startedTracks.push(track)
          return {
            status: 'ready',
            downloadPath: 'C:/Music/Song.mp3'
          }
        }
      }
    }
  }

  setActivePinia(createPinia())
  const { usePlayerStore } = await loadPlayerStoreModule()
  const store = usePlayerStore()
  store.currentTrack = {
    id: 'netease:1',
    sourceType: 'netease',
    sourceTrackId: '1',
    title: 'Song',
    artist: 'Artist'
  }

  await store.downloadCurrentTrack()

  assert.equal(startedTracks[0].id, 'netease:1')
  assert.equal(store.currentTrack.downloadStatus, 'ready')
  assert.equal(store.currentTrack.downloadPath, 'C:/Music/Song.mp3')

  delete global.window
})
