const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function loadPlayerStoreModule() {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/stores/playerStore.js')).href
  return import(moduleUrl)
}

test('player store captures online playback errors instead of throwing to the UI', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  global.window = {
    api: {
      player: {
        getState: async () => ({}),
        play: async () => {
          throw new Error('should not reach play when stream resolution fails')
        }
      },
      online: {
        resolveStreamUrl: async () => {
          throw new Error('Stream URL resolution failed: timeout of 15000ms exceeded')
        },
        getLyrics: async () => ({
          status: 'missing',
          content: '',
          errorMessage: ''
        }),
        retryLyrics: async () => ({
          status: 'missing',
          content: '',
          errorMessage: ''
        })
      }
    }
  }

  setActivePinia(createPinia())
  const { usePlayerStore } = await loadPlayerStoreModule()
  const store = usePlayerStore()

  await store.play({
    id: 'netease:1',
    sourceType: 'netease',
    sourceTrackId: '1',
    title: 'Song',
    artist: 'Artist',
    streamUrl: ''
  })

  assert.equal(store.playbackError, '当前歌曲暂不可播放，请稍后重试')
  assert.equal(store.isPlaying, false)
  assert.equal(store.currentTrack, null)

  delete global.window
})
